// Location for the visible app (docs/domain/travel-time.md, "Opt-in and
// permissions", "When a fix is taken", "Interactions"): the switch, the
// grant, one-shot fixes while the screen is visible, the hold following the
// route, the reminder sheet's default and the tile's and `Remind me`'s
// sailing. Everything location-derived stays in AppGraph.here's memory.
package dev.whenboat.app.ui

import dev.whenboat.app.AppGraph
import dev.whenboat.app.Profile
import dev.whenboat.app.ProfileKind
import dev.whenboat.app.here.HereQuestion
import dev.whenboat.app.here.HereRoute
import dev.whenboat.app.here.LocationAccess
import dev.whenboat.app.reminders.ArmedReminder
import dev.whenboat.app.settings.AppSettings
import dev.whenboat.app.settings.locationSwitchOn
import dev.whenboat.app.trips.RouteQuestion
import dev.whenboat.core.engine.Here
import dev.whenboat.core.engine.PlaceLeg
import dev.whenboat.core.engine.TravelMode
import dev.whenboat.core.engine.TravelTuning
import dev.whenboat.core.engine.remindTarget
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Job
import kotlinx.coroutines.coroutineScope
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.collectLatest
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.distinctUntilChanged
import kotlinx.coroutines.flow.filterNotNull
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.flow.stateIn
import kotlinx.coroutines.launch
import java.time.Duration

/** A new fix is asked for this long before the band expires: with the 15 s timeout it lands in time. */
private const val REFIX_BEFORE_EXPIRY_SECONDS = 45L

/**
 * What a fix is looked up for: while visible, a new route, mode or parking
 * gets a fix when there's no usable band to it. None for a mode without a
 * table (bike, transit, other): no request at all.
 */
internal fun HereRoute.fixKey(): Triple<String, TravelMode, Int?>? = Triple(from, mode, parking).takeIf { estimated || trip != null }

/** The commute model takes a fix with no route too: it is what finds the nearest terminal. */
private val NO_ROUTE = Triple("", TravelMode.Walk, null as Int?)

/**
 * Confirming fixes per start (a show, the switch, a new route): the spec's one more fix 20 s later, and one
 * further when that one named yet another terminal or came too soon. Bounded, so nothing asks in a loop.
 */
private const val CONFIRM_TRIES = 2

/** A question with no answer is asked again after this long, as long as the router is left alone after one. */
private const val EXACT_AGAIN_MILLIS = 60_000L

/** The route a more exact time is asked for: none while the answer starts from a saved place or a cleared start. */
internal fun MainUiState.exactRoute(): HereRoute? = hereRoute?.takeIf { startsHere }

/**
 * Asks each question of [due] the rider said yes to (its `true`), and again
 * a minute after one that brought no answer, until the question changes
 * or goes; an answer takes it away. [still]: the fix it is about still counts.
 * Before a yes nothing is asked: [offer] shows the choice instead.
 */
internal suspend fun keepAsking(
    due: Flow<Pair<HereQuestion, Boolean>?>,
    offer: () -> Unit,
    still: (HereQuestion) -> Boolean,
    ask: suspend (HereQuestion) -> Unit,
) = due.distinctUntilChanged().collectLatest { next ->
    val (q, yes) = next ?: return@collectLatest
    if (!yes) return@collectLatest offer()
    while (true) {
        if (still(q)) ask(q)
        delay(EXACT_AGAIN_MILLIS)
    }
}

/** The sheet the tile or `Remind me` opens: its sailing (null: the typed one), and the `here` its default may use. */
data class RemindChoice(
    val sailingId: String?,
    val here: Here?,
)

@Suppress("LongParameterList") // The graph, the screen's flows and the scope it runs in.
class HereController(
    private val g: AppGraph,
    private val profile: StateFlow<Profile>,
    private val settings: StateFlow<AppSettings>,
    private val main: StateFlow<MainUiState?>,
    private val editor: SettingsEditor,
    private val scope: CoroutineScope,
) {
    /** `From where you are` in Settings: the grant. */
    val location: StateFlow<LocationUi> =
        g.here.access
            .map { LocationUi(it) }
            .stateIn(scope, SharingStarted.Eagerly, LocationUi())

    init {
        // When the route, `T`, mode or `near` changes, the fix in memory is looked up for it and the hold
        // follows. No new request: only the visible screen takes fixes.
        scope.launch {
            main.map { it?.hereRoute }.distinctUntilChanged().collect { r ->
                if (r != null) g.here.onRoute(g.travelTable(profile.value), r, profile.value.now())
            }
        }
    }

    /** The question was due this visit: it stays on screen until it is answered. */
    private val exactDue = MutableStateFlow(false)

    /** `More exact times` may be offered: live data, and not a rider the store says is under 13. */
    private val exactAllowed = combine(profile, g.age.group) { p, age -> p.kind == ProfileKind.Live && age.allowsAlerts }

    /**
     * `More exact times` as Settings shows it: on or off, or null where it isn't offered.
     * Flow: docs/flows/time-to-terminal.md#ask-for-a-more-exact-time
     */
    val exact: StateFlow<Boolean?> =
        combine(exactAllowed, g.exact.state) { allowed, s -> s?.takeIf { allowed }?.let { it.on == true } }
            .stateIn(scope, SharingStarted.Eagerly, null)

    /**
     * `Want more exact times?` is on screen: unanswered, with location in use, once there was something to ask,
     * and only while the answer starts from where the rider is.
     */
    val exactAsk: StateFlow<Boolean> =
        combine(
            combine(exactAllowed, g.exact.state, exactDue) { allowed, s, due -> allowed && s != null && s.on == null && due },
            settings,
            g.here.access,
            main,
        ) { due, set, access, shown ->
            due && set.useLocation && access == LocationAccess.Precise && shown?.startsHere != false
        }.stateIn(scope, SharingStarted.Eagerly, false)

    /** The question's answer, or Settings' switch. */
    fun chooseExact(on: Boolean) {
        scope.launch { g.exact.choose(on) }
    }

    /**
     * The router's answers for where the rider is, while visible: the kept
     * ones narrow the estimate, and a new place is asked about in the
     * background. Nothing waits for it.
     */
    private suspend fun keepExact(p: Profile) {
        g.exact.load()
        coroutineScope {
            launch {
                combine(exactAllowed, g.exact.state) { allowed, s -> s?.takeIf { allowed && it.on == true }?.answers.orEmpty() }
                    .distinctUntilChanged()
                    .collect { kept ->
                        g.here.answers(kept)
                        current()?.let { g.here.onRoute(g.travelTable(p), it, p.now()) }
                    }
            }
            val routes = main.map { it?.exactRoute() }.distinctUntilChanged()
            val due =
                combine(g.here.state, routes, exactAllowed, g.exact.state) { here, route, allowed, s ->
                    val q = route?.takeIf { allowed }?.let { here.question(it, p.now()) }
                    if (s?.on == false) null else q?.let { it to (s?.on == true) }
                }
            keepAsking(
                due,
                offer = { exactDue.value = true },
                still = { q ->
                    val route = main.value?.exactRoute()
                    route != null && g.here.state.value
                        .question(route, p.now()) == q
                },
                ask = { ask(it).join() },
            )
        }
    }

    /** One question outlives the screen that asked it; [ExactTimes.ask] drops what the rider takes back meanwhile. */
    private fun ask(q: HereQuestion): Job {
        val question = RouteQuestion(q.point.latE6.toInt(), q.point.lonE6.toInt(), q.terminal, PlaceLeg.To)
        return g.scope.launch { g.exact.ask(q) { still -> g.router.ask(question, still) } }
    }

    /**
     * While visible: the show event, then with the switch on and precise
     * location granted, a fix when there's no usable band (on show, the toggle
     * tap, a new grant or route), and another at `band.observedAt + maxAge −
     * 45 s` (75 s walk, 45 s drive) so the next band normally lands before
     * this one expires. One-shot fixes only; hiding cancels a pending one (the
     * caller's scope ends). The demo's pinned clock takes one fix and no timer.
     */
    suspend fun whileVisible(p: Profile) =
        coroutineScope {
            launch { keepExact(p) }
            keepFixed(p)
        }

    private suspend fun keepFixed(p: Profile) {
        g.here.refreshAccess()
        p.trips.load()
        val shown = main.filterNotNull().first().hereRoute
        if (shown != null) g.here.onShow(shown, p.now()) else g.here.onShowNear(p.now())
        // The demo's injected fix moving (`moves`) starts over too: its old state is gone.
        // The commute model takes a fix only once this device's setup ask was answered ([locationSwitchOn]).
        combine(
            combine(settings, p.trips.device) { s, d -> s.tripModel to s.locationSwitchOn(d.askedAt) },
            g.here.access,
            main.map { it?.hereRoute?.fixKey() },
            g.here.moves,
        ) { (trips, on), access, key, moves ->
            (key ?: NO_ROUTE.takeIf { trips })?.takeIf { on && access == LocationAccess.Precise }?.let { it to moves }
        }.distinctUntilChanged()
            .collectLatest { key -> if (key != null) keepLocated(p) }
    }

    /**
     * A fix now unless there's a usable band, then one before each band
     * expires. A re-fix that brings no new band ends the timer (the next show,
     * toggle or route starts it again), so a phone without a fix never asks
     * in a loop.
     */
    private suspend fun keepLocated(p: Profile) {
        current()?.let { g.here.onRoute(g.travelTable(p), it, p.now()) }
        if (refixIn(p) == null) locate(p)
        confirm(p)
        var wait = refixIn(p).takeIf { !p.clockFrozen }
        while (wait != null) {
            delay(wait.toMillis().coerceAtLeast(0))
            val before = fixTime()
            locate(p)
            // Each fix may raise a challenger: the confirming fix follows any of them, not only the first (as on Apple and the web).
            confirm(p)
            wait = refixIn(p).takeIf { fixTime() != before }
        }
    }

    /**
     * The confirming fix (commute-model.md "Hysteresis" and "When fixes are
     * taken"): while a terminal waits in `nearHold` for its second fix, or the
     * band is precise but not yet agreeing, one more one-shot fix 20 s after
     * the first, on every visit. The demo's pinned clock can't space two
     * fixes, so it takes none. Afterwards whatever still waits is settled:
     * the screen stops saying `Finding your terminal…`.
     */
    private suspend fun confirm(p: Profile) {
        var tries = 0
        while (!p.clockFrozen && tries < CONFIRM_TRIES) {
            val due =
                g.here.state.value
                    .confirmDue(current(), p.now()) ?: break
            delay(Duration.between(p.now(), due).toMillis().coerceAtLeast(0))
            locate(p)
            tries++
        }
        g.here.settle()
    }

    /** How long until the next fix is due: [REFIX_BEFORE_EXPIRY_SECONDS] before the usable band expires; null without one. */
    private fun refixIn(p: Profile): Duration? =
        current()?.let { route ->
            val state = g.here.state.value
            if (route.trip != null) {
                // pace/cases.json `refixAt`, shared with Apple and the web.
                state.tripRefixAt(route, p.now())?.let { Duration.between(p.now(), it) }
            } else {
                state.usableBand(route, p.now())?.let { band ->
                    Duration.between(
                        p.now(),
                        band.observedAt.plus(TravelTuning.maxAge(route.mode)).minusSeconds(REFIX_BEFORE_EXPIRY_SECONDS),
                    )
                }
            }
        }

    /** When the fix in memory was taken: a re-fix that brings nothing new ends the timer. */
    private fun fixTime(): java.time.Instant? = g.here.state.value.fixObservedAt

    private fun current(): HereRoute? = main.value?.hereRoute

    private suspend fun locate(p: Profile) {
        g.here.locate(g.locationSource(p), g.travelTable(p), ::current, p::now, trips = settings.value.tripModel)
    }

    /** The main screen's `here` when it shows [from] → [to]: only then can location set the reminder sheet's default. */
    fun hereFor(
        from: String,
        to: String,
    ): Here? = main.value?.takeIf { it.hereRoute?.from == from && it.hereRoute.to == to }?.here

    /**
     * `Estimate from my location`. On: the grant is asked for by the screen
     * (the switch is the only thing that may raise the prompt), then a fix.
     * Off: everything in memory goes at once.
     */
    fun setLocation(on: Boolean) {
        if (!on) {
            g.here.clear()
            g.scope.launch { g.exact.forget() }
        }
        // The legacy key mirrors the wish, so a downgraded build shows the switch as the rider last set it.
        editor.update { if (it.tripModel) it.copy(useLocation = on, estimateFromLocation = on) else it.copy(estimateFromLocation = on) }
    }

    /**
     * `Closest to me` with location on: a fix now, as the setup button and the
     * switch take one (commute-model.md "When fixes are taken"), so the trip
     * follows where the rider is, not a terminal carried from earlier.
     */
    fun locateNow() {
        if (g.here.access.value != LocationAccess.Precise) return
        scope.launch { locate(profile.value) }
    }

    /** After the permission dialog, and back from system settings: read the grant again. */
    fun refreshAccess(): LocationAccess = g.here.refreshAccess()

    /**
     * The tile's and `Remind me`'s sheet (travel-time.md, "Typed-only
     * surfaces"): while the main screen leaves by the held estimate from here
     * ([dev.whenboat.core.engine.PacedPlan.fromBand]), remindTarget's sailing,
     * the first catchable under the sheet's own default; otherwise the typed
     * one ([tileSailing], or null for the answer's). From a saved place, or
     * with no start, where the rider is says nothing about the trip.
     * [inputs] are the stores as a cold start reads them.
     */
    fun remindChoice(
        inputs: UiInputs,
        tileSailing: String?,
    ): RemindChoice {
        g.here.refreshAccess()
        val located = mainUiState(inputs.copy(here = HereInputs(g.here.state.value, g.here.access.value, g.here.table.value)), null)
        val route = located.route
        val board = located.board
        val elsewhere = route?.let { main.value?.startsElsewhere(it.from.id, it.to.id) } == true
        val here = located.here?.takeIf { route?.plan?.paced?.fromBand == true && !elsewhere }
        val tileRoute = tileSailing?.let(DeepLink::sailingParts)?.let { it.from to it.to }
        val sameRoute = tileRoute == null || tileRoute == route?.let { it.from.id to it.to.id }
        val target =
            here?.takeIf { sameRoute }?.let { h ->
                board?.let { b -> route?.let { r -> remindTarget(b, r.plan, h, inputs.now, inputs.clock, armedMinutes(inputs.reminders)) } }
            }
        return RemindChoice(target?.sailing?.id ?: tileSailing, located.here?.takeIf { sameRoute })
    }

    private fun armedMinutes(armed: List<ArmedReminder>): (dev.whenboat.core.model.Sailing) -> Int? =
        { sailing -> armed.firstOrNull { it.sailingId == sailing.id }?.accessMinutes }
}
