// What the rider sets at both ends of the trip (docs/design/arrive-by.md):
// kept in the device file, read by the main screen only, and the questions
// about its pins. WhenBoat only.
package dev.whenboat.app.ui

import dev.whenboat.app.AppGraph
import dev.whenboat.app.Profile
import dev.whenboat.app.ProfileKind
import dev.whenboat.app.Variant
import dev.whenboat.app.data.SearchReply
import dev.whenboat.app.data.TimetableSnapshot
import dev.whenboat.app.settings.AppSettings
import dev.whenboat.app.settings.currentId
import dev.whenboat.app.settings.shownGettingThere
import dev.whenboat.app.trips.ArriveTime
import dev.whenboat.app.trips.FromChoice
import dev.whenboat.app.trips.PlaceRoutes
import dev.whenboat.app.trips.RouteQuestion
import dev.whenboat.app.trips.SavedPlace
import dev.whenboat.app.trips.ToChoice
import dev.whenboat.app.trips.TripEnds
import dev.whenboat.app.trips.answered
import dev.whenboat.core.engine.GettingThere
import dev.whenboat.core.model.TravelTable
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.distinctUntilChanged
import kotlinx.coroutines.flow.flatMapLatest
import kotlinx.coroutines.flow.flow
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.flow.stateIn
import kotlinx.coroutines.launch
import java.time.Instant

@OptIn(ExperimentalCoroutinesApi::class)
@Suppress("LongParameterList") // The graph, the screen's flows and the scope it runs in.
class EndsController(
    private val g: AppGraph,
    private val profile: StateFlow<Profile>,
    private val settings: StateFlow<AppSettings>,
    snapshot: StateFlow<TimetableSnapshot>,
    private val trips: () -> TripController,
    private val scope: CoroutineScope,
    private val main: () -> MainUiState?,
    /** The time chooses the boat again: the one the rider tapped is let go. */
    private val letGo: () -> Unit,
) {
    private val offered = Variant.current.bothEnds

    /** A sheet is open, where a new place needs the table. */
    private val opened = MutableStateFlow(false)

    private val stored: Flow<TripEnds> =
        combine(profile.flatMapLatest { it.trips.device }, snapshot) { d, snap -> d.ends.following(snap::currentId) }.distinctUntilChanged()

    /** The travel table, read only once a place needs it. */
    private val table: Flow<TravelTable?> =
        combine(profile, combine(stored, opened) { ends, open -> open || ends.places.isNotEmpty() }.distinctUntilChanged(), ::Pair)
            .flatMapLatest { (p, wanted) -> flow { emit(if (wanted) g.travelTable(p).table() else null) } }

    /** Null where the product has neither end. */
    val inputs: StateFlow<EndsInputs?> =
        combine(stored, table) { ends, t -> EndsInputs(ends, t).takeIf { offered } }
            .stateIn(scope, SharingStarted.Eagerly, if (offered) EndsInputs() else null)

    fun opened() {
        opened.value = true
    }

    private fun update(change: (TripEnds) -> TripEnds) {
        scope.launch {
            val p = profile.value
            val snap = p.timetable.snapshot.value
            p.trips.update { it.copy(ends = change(it.ends.following(snap::currentId))) }
        }
    }

    private val from: String? get() =
        main()
            ?.route
            ?.from
            ?.id

    /** Null: where they are now, or their own minutes. */
    fun leave(choice: FromChoice?) {
        val from = from ?: return
        update { it.leaving(from, choice) }
    }

    /** `Where you are now`; the screen turns location on when it is off. */
    fun leaveFromHere() {
        val from = from ?: return
        leave(null)
        if (settings.value.shownGettingThere(from) == GettingThere.Other) {
            val usual = GettingThere.entries.firstOrNull { it.wire == settings.value.gettingThere && it != GettingThere.Other }
            trips().gettingThere(usual ?: GettingThere.Walk, from)
        }
    }

    /** `Your own time`: the terminal's typed minutes, as in Settings. */
    fun leaveInOwnTime(minutes: Int) {
        val from = from ?: return
        leave(null)
        trips().typedMinutes(from, minutes)
        // With location on an estimate would win: this is the mode row's `Custom time`.
        if (trips().inputs.value.locationOn) trips().gettingThere(GettingThere.Other, from)
    }

    /** Where they go after the ferry and when they need to be there, for the trip on screen. */
    fun arrive(
        at: Instant,
        going: ToChoice,
    ) {
        val route = main()?.route ?: return
        letGo()
        val now = profile.value.now()
        update { it.going(route.to.id, going).copy(time = ArriveTime(at, now, route.from.id, route.to.id)) }
    }

    fun clearTime() {
        letGo()
        update { it.copy(time = null) }
    }

    fun save(place: SavedPlace) = update { it.adding(place) }

    fun remove(id: String) = update { it.removing(id) }

    /** The router's answer for a pin. The demo asks nothing. */
    suspend fun ask(question: RouteQuestion): PlaceRoutes? = if (profile.value.kind == ProfileKind.Demo) null else g.router.ask(question)

    /** The address field's question; null where nothing is sent (the demo, a child by the store's age) or there is no search. */
    val search: (suspend (String) -> SearchReply)?
        get() = g.search::ask.takeIf { profile.value.kind != ProfileKind.Demo && g.age.group.value.allowsAlerts && g.search.offered }

    /**
     * Better minutes for the places on screen: the screen draws again when they come.
     * Flow: docs/flows/arrive-by.md#ask-the-router
     */
    fun askFor(state: MainUiState) {
        val route = state.route ?: return
        // The store's age group can arrive after a place was set.
        if (!g.age.group.value.allowsAlerts) return
        for (q in state.ends?.questions(route.from.id, route.to.id).orEmpty()) {
            scope.launch { ask(q)?.let { answer -> update { it.answered(q, answer) } } }
        }
    }
}
