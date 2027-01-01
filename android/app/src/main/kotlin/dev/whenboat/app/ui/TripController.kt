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
import dev.whenboat.app.here.grant
import dev.whenboat.app.settings.AppSettings
import dev.whenboat.app.settings.TerminalTime
import dev.whenboat.app.settings.TripSeed
import dev.whenboat.app.settings.currentId
import dev.whenboat.app.settings.currentTrips
import dev.whenboat.app.settings.typedTime
import dev.whenboat.app.trips.StoredHint
import dev.whenboat.app.trips.TripDevice
import dev.whenboat.app.trips.tripInput
import dev.whenboat.core.engine.GettingThere
import dev.whenboat.core.engine.Located
import dev.whenboat.core.engine.TripChoice
import dev.whenboat.core.engine.TripEstimate
import dev.whenboat.core.engine.TripFix
import dev.whenboat.core.engine.TripInput
import dev.whenboat.core.engine.TripKey
import dev.whenboat.core.engine.TripLook
import dev.whenboat.core.engine.TripPair
import dev.whenboat.core.engine.TripSource
import dev.whenboat.core.engine.TripStop
import dev.whenboat.core.engine.WelcomeState
import dev.whenboat.core.engine.chooseTrip
import dev.whenboat.core.engine.defaultDestination
import dev.whenboat.core.engine.neverTowardsHere
import dev.whenboat.core.engine.pickStop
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
import kotlinx.coroutines.flow.flatMapLatest
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.flow.stateIn
import kotlinx.coroutines.launch
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import java.time.Instant

/** A look is remembered after this long on one trip (commute-model.md "Trip memory"), or at once on an action. */
const val LOOK_AFTER_MS = 10_000L

/**
 * The first frame (commute-model.md "When fixes are taken"): with location on
 * and nothing held, the trip is drawn at once without its caption, which
 * shows at the first fix or after this long, whichever comes first.
 */
const val FIRST_FRAME_MS = 1_000L

/** `Finding your terminal…` gives up after this long, a fix in hand or not (as on Apple). */
const val FINDING_MAX_MS = 55_000L

/** `Not your trip? Tap to change.` shows until the rider's first pick or the third visit. */
const val HINT_VISITS = 3

/**
 * Whether `Not your trip? Tap to change.` shows (commute-model.md, the
 * main screen's hint): only under a trip the app picked, by
 * location or from what it learned, never under the rider's own (a pick, or
 * the seed from setup or migration) or a running On my way trip, which a tap
 * can't change, and only until it has been seen [HINT_VISITS] times or the
 * rider has used the route picker.
 */
internal fun tripHint(
    choice: TripChoice?,
    device: TripDevice,
    /** This visit was counted already: it keeps the hint to its end, even when that count reached the limit. */
    counted: Boolean = false,
): Boolean {
    val ridersOwn = choice?.source == TripSource.Pick || choice?.source == TripSource.Trip
    val appPicked = choice != null && !ridersOwn && (choice.source == TripSource.Near || device.memory.any { !it.seeded })
    return appPicked && !device.hint.done && device.hint.visits - (if (counted) 1 else 0) < HINT_VISITS
}

/** Why the terminal list shows instead of an answer. */
enum class PickReason { Chosen, Refused, Approximate, NoFix, Far }

/** What stands in front of the main screen, if anything. */
sealed interface SetupUi {
    /** The stores are still being read: nothing yet (never the ask by mistake). */
    data object Loading : SetupUi

    data object None : SetupUi

    /** The first-run ask: `Continue`, then the system's own question. */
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
    /** [FINDING_MAX_MS] has passed since the ask was answered: never `Finding…` again. */
    gaveUp: Boolean = false,
): SetupUi =
    when {
        !useLocation -> SetupUi.Pick(PickReason.Chosen)
        access == LocationAccess.Approximate -> SetupUi.Pick(PickReason.Approximate)
        access != LocationAccess.Precise -> SetupUi.Pick(PickReason.Refused)
        (here.attempting || !here.answered || here.waiting) && !gaveUp -> SetupUi.Finding
        here.far -> SetupUi.Pick(PickReason.Far)
        else -> SetupUi.Pick(PickReason.NoFix)
    }

/** `Now showing … to …, near you.` and the trip it is about: said only while that trip is still the one on screen. */
data class SaidTrip(
    val text: String,
    val from: String,
    val to: String,
)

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

    /**
     * What the rider does to the trip, and the looks it leaves, one after another in the order asked. Each reads the
     * settings and the trip file before it writes, and two reads can come back in either order. Taken on the main
     * thread as the tap lands.
     */
    private val taps = Mutex()
    private val visible = MutableStateFlow(false)
    private val chosen = MutableStateFlow<TripChoice?>(null)
    private val said = MutableStateFlow<SaidTrip?>(null)
    private var announcedVisit = -1
    private var shownVisit = -1

    /** The visit's first frame: the caption waits for the first fix, at most [FIRST_FRAME_MS]. */
    private val firstFrame = MutableStateFlow(false)

    /** `Finding your terminal…` has waited [FINDING_MAX_MS]. */
    private val gaveUp = MutableStateFlow(false)

    /** The rider asked for the list instead of waiting for location: it stays until they pick, whatever a fix says. */
    private val ownList = MutableStateFlow(false)

    /**
     * The terminal the first run's first fix named, not confirmed yet
     * ([HereState.likely]). Kept once taken, so a trip on screen never falls
     * back to the region's default pair. In memory only.
     */
    private var firstRunLocated: Located? = null

    /** This visit counted the hint: it stays to the visit's end. */
    private val hintCounted = MutableStateFlow(false)

    /** The look this visit already recorded at once (an action), so the ten seconds don't record it again. */
    private var actedLook: Pair<Int, TripPair>? = null

    /** What the last choice read besides the located terminal: a change in it is the rider's or the clock's, never announced. */
    private var chosenFrom: Any? = null

    /** What the last choice read besides the fix: a new fix alone never lets the clock turn the trip (rule 5). */
    private var chosenBesidesFix: Any? = null

    /** The unpicked entry this visit's automatic look wrote: a pick in the same visit replaces it. */
    private var visitLook: Pair<Int, TripKey>? = null

    /**
     * The first run is under way: the ask was answered in this process, or in
     * an earlier one that ended before any trip was known ([takeUpFirstRun]).
     * Only then may Finding or the list stand in.
     */
    private val firstRun = MutableStateFlow(false)

    /** The terminal location holds now, for the picker's `Closest to me` value; null with none. */
    fun closestTerminal(): String? = located(settings.value)?.terminal

    /** The main screen is on screen now. */
    val isVisible: Boolean get() = visible.value

    /** The trip the engine chose for the main screen; null before the first choice. */
    val choice: StateFlow<TripChoice?> = chosen.asStateFlow()

    /**
     * `Now showing … to …, near you.`: read by the screen once nothing covers
     * the main screen (a sheet, the picker, another screen), then
     * [announced]. The screen drops it when the trip on screen is no longer
     * the one it names.
     */
    val announcement: StateFlow<SaidTrip?> = said.asStateFlow()

    fun announced() {
        said.value = null
    }

    /** The memory, as Settings lists it. */
    val memory: StateFlow<TripDevice> =
        profile.flatMapLatest { it.trips.device }.stateIn(scope, SharingStarted.Eagerly, TripDevice())

    private fun on(
        s: AppSettings,
        access: LocationAccess,
    ) = s.useLocation && access == LocationAccess.Precise

    /** What the models read: the memory, the decision, whether location is on, the choice and the hint. */
    val inputs: StateFlow<TripsInputs> =
        combine(
            combine(memory, profile.flatMapLatest { it.trips.decision }) { d, decision -> d to decision },
            settings,
            g.here.access,
            combine(chosen, firstFrame) { c, first -> c to first },
            hintCounted,
        ) { (d, decision), s, access, (c, first), counted ->
            // The first frame draws the trip at once, without the caption the first fix may be about to change.
            val shown = if (first) c?.copy(caption = null, spokenCaption = null) else c
            TripsInputs(
                snapshot.value.currentTrips(d.memory),
                decision,
                on(s, access),
                shown,
                hint = tripHint(c, d, counted),
                canLocate = g.canLocate(profile.value),
            )
        }.stateIn(scope, SharingStarted.Eagerly, TripsInputs())

    /**
     * The picker's `Near you` (commute-model.md "The one-tap override", :core
     * `nearYou`): the terminal location holds or the candidates, then the
     * terminals within 30 minutes of the fix the hold used, quickest first, at
     * most 4, among those the picker lists; empty with location off, nothing
     * held, or when that would be one terminal or every terminal listed. In memory only.
     */
    val near: StateFlow<List<String>> =
        combine(g.here.state, g.here.access, settings, g.here.table, snapshot) { here, access, s, table, snap ->
            if (on(s, access)) here.nearYou(table, access.grant(), snap.boardingTerminals.map { it.id }) else emptyList()
        }.distinctUntilChanged().stateIn(scope, SharingStarted.Eagerly, emptyList())

    val setup: StateFlow<SetupUi> =
        combine(
            combine(profile, settings, device) { p, s, d -> Triple(p, s, d) },
            combine(chosen, firstRun, gaveUp) { c, f, late -> Triple(c, f, late) },
            g.here.state,
            g.here.access,
            ownList,
        ) { (p, s, d), (c, first, late), here, access, own ->
            val located = s.useLocation && access == LocationAccess.Precise
            when {
                p.kind == ProfileKind.Demo -> SetupUi.None

                d == null -> SetupUi.Loading

                d.askedAt == null -> SetupUi.Ask

                own -> SetupUi.Pick(PickReason.Chosen)

                c == null -> SetupUi.Loading

                c.from != null && c.to != null -> SetupUi.None

                // After the first run the main screen never shows a location prompt: the default pair, with no caption.
                !first -> SetupUi.None

                else -> noTripSetup(s.useLocation, access, here, late)
            }
        }.stateIn(scope, SharingStarted.Eagerly, SetupUi.Loading)

    init {
        scope.launch {
            profile.collect { p ->
                takeUpFirstRun(p)
                loaded.value = p
            }
        }
        // The trip is chosen again on a show, a newly held terminal, a new fix (rule 5), a pick, a remembered trip, new
        // settings, a new timetable, or when On my way starts or ends: never on a clock tick or a realtime poll, so
        // nothing changes under the rider's thumb.
        scope.launch {
            combine(
                combine(
                    loaded,
                    snapshot.map { Triple(it.manifest, it.catalog, it.days.keys) }.distinctUntilChanged(),
                    visit,
                    g.onTheWay.pair,
                ) { p, snap, v, _ ->
                    Triple(p, snap, v)
                },
                settings.map { it.seed to it.useLocation }.distinctUntilChanged(),
                g.here.state
                    .map { it.located() to it.tripFix() }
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

    /**
     * The app was closed before its first trip was remembered: the first run
     * goes on, so the trip comes from where the rider is, not the region's
     * default pair (commute-model.md "What each answer does").
     * Flow: docs/flows/trip.md#take-up-an-unfinished-first-run
     */
    private suspend fun takeUpFirstRun(p: Profile) {
        val d = p.trips.load()
        val s = p.settingsNow()
        if (p.kind == ProfileKind.Demo) return
        val known = d.memory.isNotEmpty() || d.pick != null || tripSeed(p.timetable.snapshot.value, s) != null
        val granted = g.here.refreshAccess() == LocationAccess.Precise
        if (setupState(s.useLocation, d.askedAt, granted, known).find) startFinding()
    }

    /** `Finding your terminal…` may show from now, for [FINDING_MAX_MS] at most. */
    private fun startFinding() {
        firstRun.value = true
        gaveUp.value = false
        scope.launch {
            delay(FINDING_MAX_MS)
            gaveUp.value = true
        }
    }

    private fun located(s: AppSettings): Located? =
        g.here.state.value
            .located()
            .takeIf { on(s, g.here.access.value) }

    /**
     * What the trip starts from: the located terminal, or on a first run (no
     * trip remembered or set up) the terminal the first fix named, until a
     * confirming fix decides (commute-model.md "What each answer does").
     * Flow: docs/flows/trip.md#start-from-the-located-terminal
     */
    private fun tripLocated(
        s: AppSettings,
        nothingKnown: Boolean,
    ): Located? {
        val located = located(s)
        if (located != null || !on(s, g.here.access.value)) {
            firstRunLocated = null
            return located
        }
        if (firstRun.value) {
            firstRunLocated = g.here.state.value
                .likely() ?: firstRunLocated
        }
        return firstRunLocated.takeIf { nothingKnown }
    }

    private fun tripFix(s: AppSettings): TripFix? =
        g.here.state.value
            .tripFix()
            .takeIf { on(s, g.here.access.value) }

    /**
     * While On my way runs its two terminals are the input's trip, which nothing else outranks.
     * Flow: docs/flows/trip.md#keep-a-trip-in-progress
     */
    private fun input(
        p: Profile,
        s: AppSettings,
        d: TripDevice,
        also: Set<String> = emptySet(),
        /** What the trip starts from: its timetables decide the default destination. */
        located: Located? = located(s),
    ): TripInput =
        p.timetable.snapshot.value
            .let { snap ->
                snap.tripInput(
                    p.now(),
                    d.memory,
                    d.pick,
                    located,
                    tripSeed(snap, s),
                    also,
                    g.engineLanguage(),
                    tripFix(s),
                    trip = g.onTheWay.pair.value,
                )
            }

    /** Flow: docs/flows/trip.md#hold-the-trip-on-screen */
    @Suppress("CyclomaticComplexMethod") // The first frame's wait, the settle, the announcement and the visit's first choice.
    private suspend fun choose(
        p: Profile,
        v: Int,
    ) {
        val s = p.settingsNow()
        val snap = p.timetable.snapshot.value
        if (!snap.hasData) {
            chosen.value = null
            return
        }
        // The first fix ends the first frame (the trip was drawn at once: a glance never reads a blank screen).
        if (located(s) != null) firstFrame.value = false
        val now = p.now()
        // Settled where it is stored: a pick the rider makes meanwhile is never undone by the one before it.
        val located = located(s)
        val settled = p.trips.update { it.copy(pick = settlePick(it.pick, located, now)) }
        val from = tripLocated(s, nothingKnown = settled.memory.isEmpty() && tripSeed(snap, s) == null)
        val input = input(p, s, settled, located = from)
        val previous = chosen.value
        val besidesFix =
            listOf(v, input.trip, settled.pick, settled.memory, s.seed, s.useLocation, snap.manifest, snap.catalog, snap.days.keys, from)
        // A new fix, and nothing else, that leaves the trip on screen as it is (rule 5): the clock rules wait for a show.
        if (previous != null && besidesFix == chosenBesidesFix && neverTowardsHere(input, previous) == previous) return
        chosenBesidesFix = besidesFix
        val next = chooseTrip(input)
        // Said once a visit, and only when the located terminal alone turned the trip within this visit:
        // never for the rider's own pick or flip, On my way starting or ending, a new visit, a clock rule or a new timetable.
        val basis = listOf(input.trip, settled.pick, settled.memory, s.seed, s.useLocation, snap.manifest, snap.catalog)
        if (shownVisit == v && announcedVisit != v && basis == chosenFrom) {
            tripAnnouncement(previous, next, input.catalog, input.lang)?.let {
                announcedVisit = v
                said.value = SaidTrip(it, next.from.orEmpty(), next.to.orEmpty())
            }
        }
        val firstChoice = shownVisit != v
        chosenFrom = basis
        shownVisit = v
        chosen.value = next
        if (next.from != null && next.to != null) firstRun.value = false
        if (visible.value) shown(p, next, settled, firstChoice)
    }

    /**
     * A choice while visible. The visit's first renews a pick it shows
     * (`lastShownAt`). The hint counts the visit once, when it shows: with the
     * first choice, or later with a fix or a remembered trip.
     */
    private suspend fun shown(
        p: Profile,
        next: TripChoice,
        d: TripDevice,
        first: Boolean,
    ) {
        val renew = first && next.source == TripSource.Pick && d.pick != null
        val counted = !hintCounted.value && tripHint(next, d)
        if (counted) hintCounted.value = true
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
        val s = p.settingsNow()
        firstFrame.value = located(s) == null && on(s, g.here.access.value)
        hintCounted.value = false
        visible.value = true
        visit.value++
        if (firstFrame.value) {
            scope.launch {
                delay(FIRST_FRAME_MS)
                firstFrame.value = false
            }
        }
    }

    fun onHide() {
        visible.value = false
        firstFrame.value = false
        // Said within a visit or not at all: a held announcement never outlives the visit.
        said.value = null
    }

    private suspend fun look(
        pair: TripPair,
        acted: Boolean = false,
    ) {
        val p = profile.value
        taps.withLock {
            val s = p.settingsNow()
            val key = visit.value to pair
            val c = chosen.value?.takeIf { it.from == pair.from && it.to == pair.to && actedLook != key } ?: return
            if (acted) actedLook = key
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
        }
        g.afterDataChange(p)
    }

    /**
     * The rider acted on the trip on screen (opened its timetable): the look
     * counts at once, not after ten seconds (commute-model.md "When a look is
     * recorded"), and once a visit.
     */
    fun actedOn() {
        val c = chosen.value
        val pair = c?.from?.let { f -> c.to?.let { TripPair(f, it) } }
        if (pair != null && visible.value) scope.launch { look(pair, acted = true) }
    }

    /**
     * An alert the rider set for the trip on screen, or `On my way`, is a look
     * that counts as a pick, in the memory only (it never becomes the stored
     * pick), as on Apple and the web. It replaces this visit's automatic entry.
     */
    fun alertSet(
        from: String,
        to: String,
    ) {
        val c = chosen.value
        if (c?.from != from || c.to != to) return
        scope.launch {
            val p = profile.value
            taps.withLock {
                val s = p.settingsNow()
                actedLook = visit.value to TripPair(from, to)
                val near = located(s)?.let { it.terminal ?: it.candidates.firstOrNull() }
                val now = lookNow()
                val replaces = visitLook?.takeIf { it.first == visit.value }?.second
                val look = TripLook(near, from, to, picked = true, guessed = false, boatAt = now.boatAt, est = now.est, replaces = replaces)
                p.trips.update { d -> d.copy(memory = recordLook(d.memory, look, p.now(), p.timetable.snapshot.value.timeZone)) }
            }
            g.afterDataChange(p)
        }
    }

    /**
     * The rider picked [pair] (the picker, the flip button, a link): it shows
     * at once and is remembered at once. Null is `Closest to me`: the pick is
     * cleared and the engine chooses again. While On my way runs, a pair opened
     * from outside the main screen is only remembered: the trip keeps its
     * terminals and where the rider set out to be.
     */
    fun pick(pair: TripPair?) {
        scope.launch {
            val p = profile.value
            if (taps.withLock { save(p, pair) }) g.afterDataChange(p)
        }
    }

    /** Saves the rider's pick of [pair]; false when this timetable has no boats for it. Under [taps]. */
    private suspend fun save(
        p: Profile,
        pair: TripPair?,
    ): Boolean {
        val s = p.settingsNow()
        val snap = p.timetable.snapshot.value
        if (pair != null &&
            !(snap.serves(BrowseRoute(pair.from, pair.to)) && BrowseRoute(pair.from, pair.to).inProduct())
        ) {
            return false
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
                ends =
                    if (pair == null || g.onTheWay.pair.value != null) {
                        now.ends
                    } else {
                        now.ends.following(snap::currentId).only(pair.to)
                    },
            )
        }
        return true
    }

    /**
     * The picker's one tap on [stop] of the trip [shown] (`:core pickStop`): the
     * other end stays, picking the terminal there swaps the trip, and where no
     * boat goes from a new FROM to it, the engine's likely destination takes
     * its place. A pick, never the seed.
     * Flow: docs/flows/trip.md#settle-a-pick
     */
    fun pickStop(
        stop: RouteStop,
        terminal: String,
        shown: BrowseRoute,
    ) {
        val end = if (stop == RouteStop.From) TripStop.From else TripStop.To
        scope.launch {
            val p = profile.value
            val saved =
                taps.withLock {
                    val input = input(p, p.settingsNow(), p.trips.load(), setOf(terminal))
                    val pair =
                        pickStop(input.catalog, input.boards, TripPair(shown.from, shown.to), end, terminal, p.now(), input.timeZone)
                    pair != null && save(p, pair)
                }
            if (saved) g.afterDataChange(p)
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
            taps.withLock {
                val input = input(p, p.settingsNow(), p.trips.load(), setOf(from))
                val to = defaultDestination(input.catalog, input.boards, from, p.now(), input.timeZone) ?: return@launch
                p.settings.update { it.copy(seed = TripSeed(from, to)) }
                p.trips.update { it.copy(askedAt = it.askedAt ?: p.now()) }
                // Chosen instead of waiting for location: the rider's own pick, so a fix that lands later doesn't turn it.
                if (ownList.value) save(p, TripPair(from, to))
                ownList.value = false
            }
            g.afterDataChange(p)
        }
    }

    /** `Pick a terminal myself` while `Finding your terminal…` shows: the list, with location left on for the next visit. */
    fun stopFinding() {
        if (setup.value == SetupUi.Finding) ownList.value = true
    }

    /** The first-run ask's answer. [useLocation] is the rider's wish; the grant is the OS's. */
    fun answerAsk(useLocation: Boolean) {
        scope.launch {
            val p = profile.value
            ownList.value = false
            if (useLocation) startFinding() else firstRun.value = true
            p.settings.update { it.copy(useLocation = useLocation, welcome = WelcomeState.Started) }
            p.trips.update { it.copy(askedAt = it.askedAt ?: p.now()) }
            if (!useLocation) g.here.clear()
            g.afterDataChange(p)
        }
    }

    /** The main screen's `Getting there` row ([choosingGettingThere]), then everything follows as after Settings. */
    fun gettingThere(
        choice: GettingThere,
        from: String? = null,
    ) {
        scope.launch {
            profile.value.settings.update { it.choosingGettingThere(choice, from) }
            g.afterDataChange(profile.value)
        }
    }

    /** The row's `Time to {FROM}` dialog ([withTypedMinutes]). */
    fun typedMinutes(
        terminal: String,
        minutes: Int,
    ) {
        scope.launch {
            profile.value.settings.update { it.withTypedMinutes(terminal, minutes) }
            g.afterDataChange(profile.value)
        }
    }

    /** `Forget my trips`, after any pick still being saved, so none comes back. */
    fun forget() {
        scope.launch { taps.withLock { g.forgetTrips(profile.value) } }
    }

    /** The one-time note after the move from commutes was read. */
    fun noteSeen() {
        scope.launch { profile.value.settings.update { s -> s.copy(carryOver = s.carryOver?.afterNote()) } }
    }
}

/**
 * The write the main screen's row makes: [from]'s own way of getting there
 * (the default and every other terminal stay as they were) and
 * `gettingThereAsked`. Any choice but `Custom time` also clears
 * [from]'s `ownTime`, Settings' `Use WhenBoat's estimate`: a rider who picks
 * a way there at a terminal they reach their own way asked for an estimate
 * (docs/design/mode-picker.md, "What a tap does"). With no FROM, the default.
 */
internal fun AppSettings.choosingGettingThere(
    choice: GettingThere,
    from: String?,
    clearOwnTime: Boolean = true,
): AppSettings {
    if (from == null) return copy(gettingThere = choice.wire, gettingThereAsked = true)
    val had = terminals[from] ?: TerminalTime()
    val own = had.ownTime && !(clearOwnTime && choice != GettingThere.Other)
    return copy(gettingThereAsked = true, terminals = terminals + (from to had.copy(ownTime = own, gettingThere = choice.wire)))
}

/** [terminal]'s typed minutes, as Settings' `Time to` row writes them (a carried-over time becomes the terminal's own). */
internal fun AppSettings.withTypedMinutes(
    terminal: String,
    minutes: Int,
): AppSettings = copy(terminals = terminals + (terminal to (typedTime(terminal) ?: TerminalTime()).copy(typedMinutes = minutes)))
