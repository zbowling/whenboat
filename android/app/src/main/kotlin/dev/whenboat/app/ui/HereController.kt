// Location for the visible app (docs/domain/travel-time.md, "Opt-in and
// permissions", "When a fix is taken", "Interactions"): the switch, the
// grant, one-shot fixes while the screen is visible, the hold following the
// route, the reminder sheet's default and the tile's and `Remind me`'s
// sailing. Everything location-derived stays in AppGraph.here's memory.
package dev.whenboat.app.ui

import dev.whenboat.app.AppGraph
import dev.whenboat.app.Profile
import dev.whenboat.app.here.HereRoute
import dev.whenboat.app.here.LocationAccess
import dev.whenboat.app.reminders.ArmedReminder
import dev.whenboat.app.settings.AppSettings
import dev.whenboat.app.settings.locationSwitchOn
import dev.whenboat.core.engine.Here
import dev.whenboat.core.engine.TravelMode
import dev.whenboat.core.engine.TravelTuning
import dev.whenboat.core.engine.remindTarget
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.delay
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
internal fun HereRoute.fixKey(): Triple<String, TravelMode, Int?>? = Triple(from, mode, parking).takeIf { mode.estimated || trip != null }

/** The commute model takes a fix with no route too: it is what finds the nearest terminal. */
private val NO_ROUTE = Triple("", TravelMode.Walk, null as Int?)

/**
 * Confirming fixes per start (a show, the switch, a new route): the spec's one more fix 20 s later, and one
 * further when that one named yet another terminal or came too soon. Bounded, so nothing asks in a loop.
 */
private const val CONFIRM_TRIES = 2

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
    private val snapshot: StateFlow<dev.whenboat.app.data.TimetableSnapshot>,
    private val main: StateFlow<MainUiState?>,
    private val editor: SettingsEditor,
    private val scope: CoroutineScope,
) {
    /** `From where you are` in Settings: the grant, and the usual parking for the terminal the rider browses from. */
    val location: StateFlow<LocationUi> =
        combine(g.here.access, g.here.table, main, settings) { access, table, m, s ->
            val browsing =
                m
                    ?.route
                    ?.takeIf { it.window == null }
                    ?.from
                    ?.id
            val from = browsing ?: s.browse.from ?: defaultPair(snapshot.value)?.from
            LocationUi(access, from?.let { table?.terminals?.get(it)?.parkAndWalkMinutes })
        }.stateIn(scope, SharingStarted.Eagerly, LocationUi())

    init {
        // When the route, `T`, mode or `near` changes, the fix in memory is looked up for it and the hold
        // follows. No new request: only the visible screen takes fixes.
        scope.launch {
            main.map { it?.hereRoute }.distinctUntilChanged().collect { r ->
                if (r != null) g.here.onRoute(g.travelTable(profile.value), r, profile.value.now())
            }
        }
    }

    /**
     * While visible: the show event, then with the switch on and precise
     * location granted, a fix when there's no usable band (on show, the toggle
     * tap, a new grant or route), and another at `band.observedAt + maxAge −
     * 45 s` (75 s walk, 45 s drive) so the next band normally lands before
     * this one expires. One-shot fixes only; hiding cancels a pending one (the
     * caller's scope ends). The demo's pinned clock takes one fix and no timer.
     */
    suspend fun whileVisible(p: Profile) {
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
        if (!on) g.here.clear()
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
     * surfaces"): while a hold is in memory for the route the main screen
     * shows, remindTarget's sailing, the first catchable under the sheet's own
     * default; otherwise the typed one ([tileSailing], or null for the
     * answer's). [inputs] are the stores as a cold start reads them.
     */
    fun remindChoice(
        inputs: UiInputs,
        tileSailing: String?,
    ): RemindChoice {
        g.here.refreshAccess()
        val located = mainUiState(inputs.copy(here = HereInputs(g.here.state.value, g.here.access.value)), null)
        val route = located.route
        val board = located.board
        val here = located.here?.takeIf { h -> h.held?.let { it.key == located.hereRoute?.key } == true }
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
