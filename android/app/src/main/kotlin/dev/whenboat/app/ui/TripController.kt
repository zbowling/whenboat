// The commute model on the main screen (docs/domain/commute-model.md): which
// trip shows (the engine's chooseTrip, from the held terminal, the pick and
// the trip memory), the first-run ask and its fallbacks, the rider's pick,
// and what a look writes to the device file. Nothing here reads a clock but
// the profile's, and nothing location-derived leaves the process except the
// terminal ids and minutes the spec's trip memory holds.
package dev.whenboat.app.ui

import dev.whenboat.app.AppGraph
import dev.whenboat.app.Profile
import dev.whenboat.app.ProfileKind
import dev.whenboat.app.data.TimetableSnapshot
import dev.whenboat.app.here.HereState
import dev.whenboat.app.here.LocationAccess
import dev.whenboat.app.settings.AppSettings
import dev.whenboat.app.settings.TripSeed
import dev.whenboat.app.settings.currentTrips
import dev.whenboat.app.trips.StoredHint
import dev.whenboat.app.trips.TripDevice
import dev.whenboat.app.trips.tripInput
import dev.whenboat.core.engine.GettingThere
import dev.whenboat.core.engine.Located
import dev.whenboat.core.engine.TripChoice
import dev.whenboat.core.engine.TripEstimate
import dev.whenboat.core.engine.TripInput
import dev.whenboat.core.engine.TripKey
import dev.whenboat.core.engine.TripLook
import dev.whenboat.core.engine.TripPair
import dev.whenboat.core.engine.TripSource
import dev.whenboat.core.engine.chooseTrip
import dev.whenboat.core.engine.defaultDestination
import dev.whenboat.core.engine.pickTrip
import dev.whenboat.core.engine.recordLook
import dev.whenboat.core.engine.settlePick
import dev.whenboat.core.engine.setupState
import dev.whenboat.core.engine.tripAnnouncement
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.collectLatest
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.distinctUntilChanged
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.flow.flatMapLatest
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.flow.stateIn
import kotlinx.coroutines.launch
import kotlinx.coroutines.withTimeoutOrNull
import java.time.Instant

/** A look is remembered after this long on one trip (commute-model.md "Trip memory"), or at once on an action. */
const val LOOK_AFTER_MS = 10_000L

/** The first frame waits this long for the first fix, then shows the trip without it. */
const val FIRST_FIX_WAIT_MS = 1_000L

/** `Not your trip? Tap to change.` shows until the rider's first pick or the third visit. */
const val HINT_VISITS = 3

/**
 * Whether `Not your trip? Tap to change.` shows (commute-model.md, the
 * main screen's hint): only under a trip the app picked, by
 * location or from what it learned, never under the rider's own (a pick, or
 * the seed from setup or migration), and only until it has been seen
 * [HINT_VISITS] times or the rider has used the route picker.
 */
internal fun tripHint(
    choice: TripChoice?,
    device: TripDevice,
): Boolean {
    val appPicked =
        choice != null && choice.source != TripSource.Pick && (choice.source == TripSource.Near || device.memory.any { !it.seeded })
    return appPicked && !device.hint.done && device.hint.visits < HINT_VISITS
}

/** Why the terminal list shows instead of an answer. */
enum class PickReason { Chosen, Refused, Approximate, NoFix, Far }

/** What stands in front of the main screen, if anything. */
sealed interface SetupUi {
    /** The stores are still being read: nothing yet (never the ask by mistake). */
    data object Loading : SetupUi

    data object None : SetupUi

    /** The first-run ask: `Use my location` / `Pick a terminal myself`. */
    data object Ask : SetupUi

    /** `Finding your terminal…` */
    data object Finding : SetupUi

    /** `Where do you catch the boat?` with the reason's line. */
    data class Pick(
        val reason: PickReason,
    ) : SetupUi
}

/**
 * What stands in for the answer while no trip could be chosen (commute-model.md
 * "What each answer does"). `Finding your terminal…` while a fix is on its
 * way, or a terminal waits for its confirming fix 20 s later; then the
 * terminal list, with `You're a long way from the ferry` only when a fix said
 * so. Anything else undecided is `Couldn't find you just now`. Pure.
 */
internal fun noTripSetup(
    useLocation: Boolean,
    access: LocationAccess,
    here: HereState,
): SetupUi =
    when {
        !useLocation -> SetupUi.Pick(PickReason.Chosen)
        access == LocationAccess.Approximate -> SetupUi.Pick(PickReason.Approximate)
        access != LocationAccess.Precise -> SetupUi.Pick(PickReason.Refused)
        here.attempting || !here.answered || here.waiting -> SetupUi.Finding
        here.far -> SetupUi.Pick(PickReason.Far)
        else -> SetupUi.Pick(PickReason.NoFix)
    }

/** What the main screen gives a look: the answer's boat and the estimate from here (minutes and a mode). */
data class LookNow(
    val boatAt: Instant?,
    val est: TripEstimate?,
)

@OptIn(ExperimentalCoroutinesApi::class)
@Suppress("TooManyFunctions") // One entry per thing the rider can do to their trip.
class TripController(
    private val g: AppGraph,
    private val profile: StateFlow<Profile>,
    private val settings: StateFlow<AppSettings>,
    private val snapshot: StateFlow<TimetableSnapshot>,
    private val scope: CoroutineScope,
    /** The main screen's answer for a look; read when the look is recorded. */
    private val lookNow: () -> LookNow,
) {
    /** The profile whose device file has been read. */
    private val loaded = MutableStateFlow<Profile?>(null)

    /** The device file once read; null until then, so the ask never shows by mistake. */
    private val device: StateFlow<TripDevice?> =
        combine(loaded, profile, profile.flatMapLatest { it.trips.device }) { l, p, d -> d.takeIf { l === p } }
            .stateIn(scope, SharingStarted.Eagerly, null)
    private val visit = MutableStateFlow(0)
    private val visible = MutableStateFlow(false)
    private val chosen = MutableStateFlow<TripChoice?>(null)
    private val said = MutableStateFlow<String?>(null)
    private var announcedVisit = -1
    private var shownVisit = -1

    /** What the last choice read besides the located terminal: a change in it is the rider's or the clock's, never announced. */
    private var chosenFrom: Any? = null

    /** The unpicked entry this visit's automatic look wrote: a pick in the same visit replaces it. */
    private var visitLook: Pair<Int, TripKey>? = null

    /** The first run's setup is under way (the ask answered in this process): only then may Finding or the list stand in. */
    private val firstRun = MutableStateFlow(false)

    /** The terminal location holds now, for the picker's `Closest to me` value; null with none. */
    fun closestTerminal(): String? = located(settings.value)?.terminal

    /** The main screen is on screen now. */
    val isVisible: Boolean get() = visible.value

    /** The trip the engine chose for the main screen; null before the first choice. */
    val choice: StateFlow<TripChoice?> = chosen.asStateFlow()

    /** `Now showing … to …, near you.`: read once by the screen, then [announced]. */
    val announcement: StateFlow<String?> = said.asStateFlow()

    fun announced() {
        said.value = null
    }

    /** The memory, as Settings lists it. */
    val memory: StateFlow<TripDevice> =
        profile.flatMapLatest { it.trips.device }.stateIn(scope, SharingStarted.Eagerly, TripDevice())

    private fun on(
        s: AppSettings,
        access: LocationAccess,
    ) = s.tripModel && s.useLocation && access == LocationAccess.Precise

    /** What the models read: the memory, the decision, whether location is on, the choice and the hint. */
    val inputs: StateFlow<TripsInputs> =
        combine(memory, profile.flatMapLatest { it.trips.decision }, settings, g.here.access, chosen) { d, decision, s, access, c ->
            TripsInputs(snapshot.value.currentTrips(d.memory), decision, on(s, access), c, hint = tripHint(c, d))
        }.stateIn(scope, SharingStarted.Eagerly, TripsInputs())

    val setup: StateFlow<SetupUi> =
        combine(
            combine(profile, settings, device) { p, s, d -> Triple(p, s, d) },
            combine(chosen, firstRun) { c, f -> c to f },
            g.here.state,
            g.here.access,
        ) { (p, s, d), (c, first), here, access ->
            val located = s.useLocation && access == LocationAccess.Precise
            when {
                !s.tripModel || p.kind == ProfileKind.Demo -> SetupUi.None

                d == null -> SetupUi.Loading

                setupState(s.useLocation, d.askedAt, located).ask -> SetupUi.Ask

                c == null -> SetupUi.Loading

                c.from != null && c.to != null -> SetupUi.None

                // After the first run the main screen never shows a location prompt: the default pair, with no caption.
                !first -> SetupUi.None

                else -> noTripSetup(s.useLocation, access, here)
            }
        }.stateIn(scope, SharingStarted.Eagerly, SetupUi.Loading)

    init {
        scope.launch {
            profile.collect { p ->
                p.trips.load()
                loaded.value = p
            }
        }
        // The trip is chosen again on a show, a newly held terminal, a pick, a remembered trip, new settings or a new
        // timetable: never on a clock tick or a realtime poll, so nothing changes under the rider's thumb.
        scope.launch {
            combine(
                combine(
                    loaded,
                    snapshot.map { Triple(it.manifest, it.catalog, it.days.keys) }.distinctUntilChanged(),
                    visit,
                ) { p, snap, v ->
                    Triple(p, snap, v)
                },
                settings.map { Triple(it.tripModel, it.seed, it.useLocation) }.distinctUntilChanged(),
                g.here.state
                    .map { it.located() }
                    .distinctUntilChanged(),
                g.here.access,
                memory.map { it.pick to it.memory }.distinctUntilChanged(),
            ) { (p, _, v), _, _, _, _ -> p to v }
                .collectLatest { (p, v) -> if (p != null && p === profile.value) choose(p, v) }
        }
        // A look: ten seconds on one trip while visible.
        scope.launch {
            combine(
                chosen
                    .map { c ->
                        c?.from?.let { f -> c.to?.let { TripPair(f, it) } }
                    }.distinctUntilChanged(),
                visible,
                visit,
            ) { pair, shown, _ ->
                pair.takeIf { shown }
            }.collectLatest { pair ->
                if (pair != null) {
                    delay(LOOK_AFTER_MS)
                    look(pair)
                }
            }
        }
    }

    private fun located(s: AppSettings): Located? =
        g.here.state.value
            .located()
            .takeIf { on(s, g.here.access.value) }

    private fun input(
        p: Profile,
        s: AppSettings,
        d: TripDevice,
        also: Set<String> = emptySet(),
    ): TripInput =
        p.timetable.snapshot.value
            .let { snap -> snap.tripInput(p.now(), d.memory, d.pick, located(s), tripSeed(snap, s), also) }

    @Suppress("CyclomaticComplexMethod") // The first frame's wait, the settle, the announcement and the visit's first choice.
    private suspend fun choose(
        p: Profile,
        v: Int,
    ) {
        val s = p.settingsNow()
        val snap = p.timetable.snapshot.value
        if (!s.tripModel || !snap.hasData) {
            chosen.value = null
            return
        }
        // The first frame of a visit waits (at most a second) for the first fix, so the trip doesn't jump.
        if (shownVisit != v && on(s, g.here.access.value) && located(s) == null) {
            withTimeoutOrNull(FIRST_FIX_WAIT_MS) {
                g.here.state.first {
                    it.located() != null ||
                        (it.answered && !it.attempting && !it.waiting)
                }
            }
        }
        val now = p.now()
        val d = p.trips.load()
        val pick = settlePick(d.pick, located(s), now)
        val settled = if (pick != d.pick) p.trips.update { it.copy(pick = pick) } else d
        val input = input(p, s, settled)
        val next = chooseTrip(input)
        val previous = chosen.value
        // Said once a visit, and only when the located terminal alone turned the trip within this visit:
        // never for the rider's own pick or flip, a new visit, a clock rule or a new timetable.
        val from = listOf(settled.pick, settled.memory, s.seed, s.useLocation, snap.manifest, snap.catalog)
        if (shownVisit == v && announcedVisit != v && from == chosenFrom) {
            tripAnnouncement(previous, next, input.catalog)?.let {
                announcedVisit = v
                said.value = it
            }
        }
        val firstChoice = shownVisit != v
        chosenFrom = from
        shownVisit = v
        chosen.value = next
        if (next.from != null && next.to != null) firstRun.value = false
        if (firstChoice && visible.value) shown(p, next, settled)
    }

    /**
     * The first choice of a visit, while visible: a pick it shows is renewed
     * (`lastShownAt`), once, and the hint counts the visit only when it shows.
     */
    private suspend fun shown(
        p: Profile,
        next: TripChoice,
        d: TripDevice,
    ) {
        val renew = next.source == TripSource.Pick && d.pick != null
        val counted = tripHint(next, d)
        if (!renew && !counted) return
        val now = p.now()
        p.trips.update { cur ->
            cur.copy(
                pick = if (renew) cur.pick?.copy(lastShownAt = now) else cur.pick,
                hint = if (counted) cur.hint.copy(visits = cur.hint.visits + 1) else cur.hint,
            )
        }
    }

    /**
     * The main screen became visible: a visit. A pick on screen is kept alive
     * (`lastShownAt`), the hint counts the visit, and the trip is chosen again
     * with the clock as it is now.
     */
    suspend fun onShow(p: Profile) {
        p.trips.load()
        visible.value = true
        visit.value++
    }

    fun onHide() {
        visible.value = false
    }

    private suspend fun look(pair: TripPair) {
        val p = profile.value
        val s = p.settingsNow()
        val c = chosen.value?.takeIf { it.from == pair.from && it.to == pair.to } ?: return
        if (!s.tripModel) return
        val now = lookNow()
        // Where the rider was: the held terminal, else the first candidate (as pickTrip's look).
        val near = located(s)?.let { it.terminal ?: it.candidates.firstOrNull() }
        if (c.source != TripSource.Pick) visitLook = visit.value to TripKey(near, pair.from, pair.to)
        val look =
            TripLook(
                near = near,
                from = pair.from,
                to = pair.to,
                // An automatic look is never a pick: the rider's own pick was recorded when they made it (as on Apple and the web).
                picked = false,
                guessed = c.guessed && c.source != TripSource.Pick,
                boatAt = now.boatAt,
                est = now.est,
            )
        p.trips.update { d -> d.copy(memory = recordLook(d.memory, look, p.now(), p.timetable.snapshot.value.timeZone)) }
        g.afterDataChange(p)
    }

    /**
     * The rider picked [pair] (the picker, the flip button, a link): it shows
     * at once and is remembered at once. Null is `Closest to me`: the pick is
     * cleared and the engine chooses again.
     */
    fun pick(pair: TripPair?) {
        scope.launch {
            val p = profile.value
            val s = p.settingsNow()
            val snap = p.timetable.snapshot.value
            if (!s.tripModel) return@launch
            if (pair != null &&
                !(snap.serves(BrowseRoute(pair.from, pair.to)) && BrowseRoute(pair.from, pair.to).inProduct())
            ) {
                return@launch
            }
            val d = p.trips.load()
            val result = pickTrip(input(p, s, d), pair)
            // A pick replaces the unpicked entry this visit's own look wrote.
            val replaces = visitLook?.takeIf { it.first == visit.value }?.second
            val look = result.look?.copy(replaces = replaces)
            p.trips.update { now ->
                now.copy(
                    pick = result.pick,
                    memory = look?.let { recordLook(now.memory, it, p.now(), snap.timeZone) } ?: now.memory,
                    hint = StoredHint(now.hint.visits, done = true),
                    askedAt = now.askedAt ?: p.now(),
                )
            }
            g.afterDataChange(p)
        }
    }

    /** The flip button: the way back, as a pick. */
    fun flip() {
        val c = chosen.value
        val from = c?.from
        val to = c?.to
        if (from != null && to != null) pick(TripPair(to, from))
    }

    /**
     * The terminal list: leaving from [from], to the engine's likely
     * destination. It is the seed (`chooseTrip`'s fallback, with no caption
     * and no lapse), not a pick, so the list never comes back; the look is
     * recorded after ten seconds like any other.
     */
    fun pickTerminal(from: String) {
        scope.launch {
            val p = profile.value
            val s = p.settingsNow()
            val input = input(p, s, p.trips.load(), setOf(from))
            val to = defaultDestination(input.catalog, input.boards, from, p.now(), input.timeZone) ?: return@launch
            p.settings.update { it.copy(seed = TripSeed(from, to)) }
            p.trips.update { it.copy(askedAt = it.askedAt ?: p.now()) }
            g.afterDataChange(p)
        }
    }

    /** The first-run ask's answer. [useLocation] is the rider's wish; the grant is the OS's. */
    fun answerAsk(useLocation: Boolean) {
        scope.launch {
            val p = profile.value
            firstRun.value = true
            p.settings.update { it.copy(useLocation = useLocation, estimateFromLocation = useLocation) }
            p.trips.update { it.copy(askedAt = it.askedAt ?: p.now()) }
            if (!useLocation) g.here.clear()
            g.afterDataChange(p)
        }
    }

    /** `Not walking?` answered, or `Getting there` changed. */
    fun gettingThere(choice: GettingThere) {
        scope.launch {
            profile.value.settings.update { it.copy(gettingThere = choice.wire, gettingThereAsked = true) }
            g.afterDataChange(profile.value)
        }
    }

    /** `Forget my trips`. */
    fun forget() {
        scope.launch { g.forgetTrips(profile.value) }
    }

    /** The one-time note after the move from commutes was read. */
    fun noteSeen() {
        scope.launch { profile.value.settings.update { s -> s.copy(carryOver = s.carryOver?.copy(seen = true)) } }
    }
}
