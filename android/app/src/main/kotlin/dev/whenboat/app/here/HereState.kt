// The in-memory location state (docs/domain/travel-time.md, "What stays on
// the device" and "Engine rules"): the latest fix, its bands, the last usable
// band per terminal and mode (for `confident`), and the hold. Pure and
// immutable: every transition returns a new state. Never stored, backed up,
// restored or logged: it lives only in HereSession's memory, and every type in
// it prints redacted. `question` gives the one point that may leave the device,
// on the router's grid, and only with `More exact times` on.
package dev.whenboat.app.here

import dev.whenboat.core.engine.Band
import dev.whenboat.core.engine.BasisSource
import dev.whenboat.core.engine.Fix
import dev.whenboat.core.engine.GettingThere
import dev.whenboat.core.engine.Held
import dev.whenboat.core.engine.Here
import dev.whenboat.core.engine.HereStatus
import dev.whenboat.core.engine.HoldEvent
import dev.whenboat.core.engine.HoldKey
import dev.whenboat.core.engine.Located
import dev.whenboat.core.engine.LocationGrant
import dev.whenboat.core.engine.NearCall
import dev.whenboat.core.engine.NearHold
import dev.whenboat.core.engine.NearOff
import dev.whenboat.core.engine.NearTuning
import dev.whenboat.core.engine.Nearest
import dev.whenboat.core.engine.OffReason
import dev.whenboat.core.engine.OtherWay
import dev.whenboat.core.engine.PaceBand
import dev.whenboat.core.engine.PaceEstimate
import dev.whenboat.core.engine.PaceHeld
import dev.whenboat.core.engine.PaceHoldCall
import dev.whenboat.core.engine.PaceHoldKey
import dev.whenboat.core.engine.PacedPlan
import dev.whenboat.core.engine.RefixBand
import dev.whenboat.core.engine.Straight
import dev.whenboat.core.engine.TooFar
import dev.whenboat.core.engine.TravelBasis
import dev.whenboat.core.engine.TravelDemo
import dev.whenboat.core.engine.TravelLookup
import dev.whenboat.core.engine.TravelMode
import dev.whenboat.core.engine.TravelTuning
import dev.whenboat.core.engine.TripEstimate
import dev.whenboat.core.engine.TripFix
import dev.whenboat.core.engine.UnbandedBasis
import dev.whenboat.core.engine.UsualSource
import dev.whenboat.core.engine.UsualTime
import dev.whenboat.core.engine.YouLocation
import dev.whenboat.core.engine.asksHere
import dev.whenboat.core.engine.atFrom
import dev.whenboat.core.engine.atTerminal
import dev.whenboat.core.engine.bandUsable
import dev.whenboat.core.engine.chooseMode
import dev.whenboat.core.engine.crowMm
import dev.whenboat.core.engine.exactBand
import dev.whenboat.core.engine.holdBasis
import dev.whenboat.core.engine.holdCandidate
import dev.whenboat.core.engine.lookEstimate
import dev.whenboat.core.engine.nearHold
import dev.whenboat.core.engine.nearerEnd
import dev.whenboat.core.engine.nearestPoint
import dev.whenboat.core.engine.nearestTerminal
import dev.whenboat.core.engine.onLand
import dev.whenboat.core.engine.paceBand
import dev.whenboat.core.engine.paceBasis
import dev.whenboat.core.engine.paceHold
import dev.whenboat.core.engine.places
import dev.whenboat.core.engine.refixAt
import dev.whenboat.core.engine.routerPointE6
import dev.whenboat.core.engine.straightFromHere
import dev.whenboat.core.engine.travelBand
import dev.whenboat.core.engine.unbandedBasis
import dev.whenboat.core.engine.unplaced
import dev.whenboat.core.engine.usualTakesLine
import dev.whenboat.core.engine.youLocation
import dev.whenboat.core.model.TravelTable
import java.time.Duration
import java.time.Instant

private const val MM_PER_METER = 1_000L

/** The roughest reading worth showing while a sharper one is on its way, as on Apple. */
private const val EARLY_METERS = 100.0
private val WALK_MAX_AGE = Duration.ofSeconds(TravelTuning.WALK_MAX_AGE_SECONDS)

/**
 * The route a location state is for: its terminals, the way the rider gets
 * there, today's typed minutes `T` (a hold's key), whether they are the
 * rider's own for a known origin, the parking for a drive (null: the table's
 * park-and-walk) and the typed answer's `near`. Terminal ids and minutes only.
 */
data class HereRoute(
    val from: String,
    val to: String,
    val mode: TravelMode,
    val accessMinutes: Int,
    val ownMinutes: Boolean,
    val parking: Int?,
    val near: Boolean,
    /** The commute model's side (docs/domain/commute-model.md section 3); null for a commute-era route. */
    val trip: TripSide? = null,
) {
    val key: HoldKey get() = HoldKey(from, mode, accessMinutes)

    /**
     * Whether this route has an estimate: walk and drive, and bike through
     * the commute model's `Getting there`. A saved commute window that bikes
     * keeps the rider's own minutes, as before (travel-time.md "Bike" B4).
     */
    val estimated: Boolean get() = mode.estimated && (trip != null || mode != TravelMode.Bike)

    /** Parking only changes a drive's band. */
    internal fun layer(terminal: String) = LayerKey(terminal, mode, parking.takeIf { mode == TravelMode.Drive })
}

/**
 * What the commute model's travel rules read of the settings for one route:
 * `Getting there`, the usual time `T` and the pace. Settings and minutes only.
 */
data class TripSide(
    val setting: GettingThere,
    val usual: UsualTime,
    val pace: String,
    /** The typed time to this terminal was a drive (a migrated drive leg): it stays a drive's time. */
    val typedDrive: Boolean = false,
    /** The rider reaches this terminal their own way (a bike or bus leg): its typed time is never a drive's from the setting. */
    val ownTime: Boolean = false,
) {
    /** The way [setting] estimates; null for `Custom time`. */
    val way: TravelMode? get() = TravelMode.entries.firstOrNull(setting::gives)
}

/**
 * The commute model's travel for one answer, from the in-memory state: the
 * engine's [paced] plan, the `here` its reach classes read, the estimate a
 * look may remember, and the band the pace footer shows (`From here now: 21
 * min → 17 min.`). Never stored.
 */
class HereTravel(
    val paced: PacedPlan,
    val here: Here?,
    val est: TripEstimate?,
    val effect: PaceEstimate?,
    /** A walk or bike out of reach from a fresh fix (travel-time.md "Too far from here"): the plan's `tooFar`. */
    val tooFar: TooFar? = null,
    /** Location is on and nothing says how long the rider takes (:core `unplaced`): the plan's `unplaced`. */
    val unplaced: Boolean = false,
) {
    override fun toString(): String = "HereTravel(redacted)"
}

/** The usual time's plan: no location, another surface, or nothing usable from here. */
fun usualPlan(trip: TripSide): PacedPlan =
    PacedPlan(
        basis = trip.usual.minutes,
        fromBand = false,
        travel = TravelBasis.Usual(trip.usual),
        usual = trip.usual,
        // pace/cases.json `usualLine`.
        drive = usualTakesLine(trip.usual.source, trip.usual.mode, trip.setting, ownTime = trip.ownTime, drove = trip.typedDrive),
    )

/**
 * The journey line's location side: the engine's `location` value, the
 * straight line to FROM from the fix the leave time used (only when fresh),
 * whether that fix gave a band in the chosen mode ([hereBand]), and whether
 * the rider stands at TO. Memory only; prints redacted.
 */
class JourneyFix(
    val location: YouLocation,
    val crowMm: Long?,
    val atTo: Boolean,
    /** The last instant a fresh fix counts (:core youLocation): the line goes just after, if no newer fix has come. */
    val until: Instant? = null,
    val hereBand: Boolean = false,
    /** The fix is an early reading: a sharper one is on its way. */
    val early: Boolean = false,
) {
    override fun toString(): String = "JourneyFix(redacted)"
}

fun LocationAccess.grant(): LocationGrant =
    when (this) {
        LocationAccess.Precise -> LocationGrant.Precise
        LocationAccess.Approximate -> LocationGrant.Approximate
        LocationAccess.Denied, LocationAccess.DeviceOff -> LocationGrant.Denied
    }

/** One lookup's inputs besides the fix. */
internal data class LayerKey(
    val terminal: String,
    val mode: TravelMode,
    val parking: Int?,
)

/**
 * Not a data class: its string form is redacted, like the engine's Fix, Band
 * and Held. Equality isn't needed; tests read [held] and [here].
 */
@Suppress("TooManyFunctions") // One transition per event, for the commute-era rules and the commute model until the former are removed.
class HereState private constructor(
    /** The latest fix and its demo markers (a synthetic table, an injected fix). */
    private val latest: Latest?,
    /** A fix is being taken (at most 15 s). */
    val attempting: Boolean,
    /** Why the last attempt gave no fix (`noFix`, `noTable`), until the next fix. */
    private val failure: OffReason?,
    private val lookups: Map<LayerKey, TravelLookup>,
    private val previous: Map<Pair<String, TravelMode>, Band>,
    val held: Held?,
    /** The commute model's part: the nearest-terminal hold, the gate the fix is at, the pace bands and the paced hold. */
    private val trip: TripPart = TripPart(),
    /** While [latest] is an early reading of the fix on its way ([early]): the state from before it. */
    private val before: HereState? = null,
) {
    private class TripPart(
        val near: NearHold? = null,
        /** The gate the fix observed at [atAt] was at; honoured only while that fix is current ([gateAt]). */
        val at: String? = null,
        val atAt: Instant? = null,
        val bands: Map<LayerKey, PaceBand> = emptyMap(),
        val paced: PaceHeld? = null,
        /** Why the last fix named no terminal (`far`, `outOfArea`, …); null when it named one, or before any fix. */
        val off: NearOff? = null,
        /** This visit's attempt has ended, with a fix or without one. */
        val answered: Boolean = false,
        /** No further confirming fix is coming for what is waiting (the tries ran out, or the clock is pinned). */
        val settled: Boolean = false,
        /** The last fix [near] acted on, and when it was read: the picker's `Near you` rows come from it. Memory only. */
        val nearFix: Fix? = null,
        val nearNow: Instant? = null,
        /** The straight line from the current fix to FROM in each way (:core straightFromHere). Memory only. */
        val straights: Map<LayerKey, Straight> = emptyMap(),
        /** The router's kept answers; none with `More exact times` off. */
        val answers: List<KeptAnswer> = emptyList(),
    ) {
        @Suppress("LongParameterList") // A hand-written copy: the class prints redacted, so it isn't a data class.
        fun copy(
            near: NearHold? = this.near,
            at: String? = this.at,
            atAt: Instant? = this.atAt,
            bands: Map<LayerKey, PaceBand> = this.bands,
            paced: PaceHeld? = this.paced,
            off: NearOff? = this.off,
            answered: Boolean = this.answered,
            settled: Boolean = this.settled,
            nearFix: Fix? = this.nearFix,
            nearNow: Instant? = this.nearNow,
            straights: Map<LayerKey, Straight> = this.straights,
            answers: List<KeptAnswer> = this.answers,
        ) = TripPart(near, at, atAt, bands, paced, off, answered, settled, nearFix, nearNow, straights, answers)
    }

    /**
     * The fix the bands come from, how the demo marks them, the straight
     * line from it to each terminal in the table (the journey line's `crowMm`)
     * and whether it lies on land (`onLand`, for rule 5), worked out once per
     * fix; memory only, like the fix.
     */
    private class Latest(
        val fix: Fix,
        val demo: TravelDemo,
        val crows: Map<String, Long> = emptyMap(),
        val onLand: Boolean = false,
        /** A kept answer narrows its bands. */
        val table: TravelTable? = null,
    )

    private val fix: Fix? get() = latest?.fix

    /** When the fix in memory was taken (never stored, never shown). */
    val fixObservedAt: Instant? get() = latest?.fix?.observedAt

    /** The fix in memory, while it still counts for a walk. */
    fun recentFix(now: Instant): Fix? = fix?.takeIf { Duration.between(it.observedAt, now) in Duration.ZERO..WALK_MAX_AGE }

    /** The straight line from a fix that still counts to [terminal], in whole meters. */
    fun straightMeters(
        terminal: String,
        now: Instant,
    ): Long? = recentFix(now)?.let { latest?.crows?.get(terminal) }?.let { it / MM_PER_METER }

    private val demo: TravelDemo get() = latest?.demo ?: TravelDemo()

    override fun toString(): String = "HereState(redacted)"

    private fun copy(
        latest: Latest? = this.latest,
        attempting: Boolean = this.attempting,
        failure: OffReason? = this.failure,
        lookups: Map<LayerKey, TravelLookup> = this.lookups,
        previous: Map<Pair<String, TravelMode>, Band> = this.previous,
        held: Held? = this.held,
        trip: TripPart = this.trip,
        before: HereState? = this.before,
    ) = HereState(latest, attempting, failure, lookups, previous, held, trip, before)

    /** The router's kept answers changed. With none left, a hold one of them narrowed is released. */
    fun withAnswers(answers: List<KeptAnswer>): HereState {
        if (answers == trip.answers) return this
        val paced = trip.paced?.takeUnless { answers.isEmpty() && it.band.exact }
        return copy(trip = trip.copy(answers = answers, paced = paced), before = before?.withAnswers(answers))
    }

    /**
     * What the router is asked about where the rider is, on its grid, or null:
     * not now, or nothing it would change. Never from an early reading.
     * Flow: docs/flows/time-to-terminal.md#ask-for-a-more-exact-time
     */
    fun question(
        route: HereRoute,
        now: Instant,
    ): HereQuestion? {
        val f = recentFix(now)?.takeIf { before == null }
        val side = route.trip?.takeIf { gateAt(now) != route.from }
        if (f == null || side == null) return null
        val answered = trip.answers.filter { it.terminal == route.from }.map { it.point }
        val asks = asksHere(latest?.table, route.from, f, route.near, chosen(route, side, now).band != null, answered)
        return if (asks) HereQuestion(route.from, routerPointE6(f.latE6.toInt(), f.lonE6.toInt())) else null
    }

    /** [band] as the nearest kept answer narrows it, or as it is where none counts. */
    private fun narrowed(
        terminal: String,
        mode: TravelMode,
        band: PaceBand,
    ): PaceBand {
        val f = fix ?: return band
        val kept = trip.answers.filter { it.terminal == terminal }
        val near = nearestPoint(latest?.table, terminal, f, kept.map { it.point })?.first
        val answer = kept.firstOrNull { it.point == near }
        return answer?.let { exactBand(latest?.table, terminal, mode, f, it.point, it.routes.paths(mode), band) } ?: band
    }

    /** This state without an early reading. */
    private val settledFix: HereState get() = before ?: this

    /** A fix is on its way. */
    fun attempting(): HereState = settledFix.copy(attempting = true)

    /**
     * With no fix that counts, the first reading of the fix on its way that
     * counts in the rider's way (a drive has no speed limit) shows the
     * distance and the time at once. The fix, a miss or a cancel goes on from
     * the state before it, so an early reading changes no terminal, trip, hold
     * or remembered look.
     * Flow: docs/flows/where-you-are.md#show-the-first-reading
     */
    fun early(
        fix: Fix,
        table: TravelTable,
        route: HereRoute,
        now: Instant,
    ): HereState {
        val usable =
            fix.accuracyMeters <= EARLY_METERS &&
                youLocation(LocationGrant.Precise, fix, route.mode, now).location == YouLocation.Fresh
        val wanted = attempting && before == null && recentFix(now) == null
        if (!wanted || !usable) return this
        return copy(
            latest = latest(fix, table),
            failure = null,
            lookups = emptyMap(),
            trip = trip.copy(bands = emptyMap(), straights = emptyMap()),
            before = this,
        ).lookedUp(table, route, now)
    }

    private fun latest(
        fix: Fix,
        table: TravelTable?,
    ) = Latest(
        fix,
        TravelDemo(table = table?.synthetic == true, location = fix.injected),
        table
            ?.terminals
            ?.keys
            .orEmpty()
            .mapNotNull { t -> crowMm(table, t, fix)?.let { t to it } }
            .toMap(),
        onLand(table, fix),
        table,
    )

    /** The attempt ended with nothing to look up ([reason]: `noFix`, or `noTable` when there is no table). */
    fun failed(reason: OffReason): HereState =
        settledFix.let { it.copy(attempting = false, failure = reason, trip = it.trip.copy(answered = true)) }

    /** The attempt was cancelled (hidden, switch off): nothing new is known. */
    fun stopped(): HereState = settledFix.copy(attempting = false)

    /**
     * A new fix arrived: its bands replace the last fix's, which become the
     * `previous` bands for `confident`, then the lookup event.
     */
    fun located(
        fix: Fix,
        table: TravelTable?,
        route: HereRoute?,
        now: Instant,
        grant: LocationGrant? = null,
        /** A product with one fixed pair (Woodstock): only these two ends can be chosen ([nearerEnd]). */
        onlyBetween: Pair<String, String>? = null,
    ): HereState {
        before?.let { return it.located(fix, table, route, now, grant, onlyBetween) }
        val earlier =
            lookups.entries
                .mapNotNull { (k, v) -> (v as? TravelLookup.Found)?.let { (k.terminal to k.mode) to it.band } }
                .toMap()
        return copy(
            latest = latest(fix, table),
            attempting = false,
            failure = null,
            lookups = emptyMap(),
            previous = previous + earlier,
            trip =
                if (grant == null) {
                    trip
                } else {
                    val nearest =
                        onlyBetween?.let { (a, b) ->
                            val end = nearerEnd(table, a, b, fix, grant, now)
                            Nearest(
                                end.end,
                                listOfNotNull(end.end),
                                end.via,
                                end.off,
                                end.close,
                                end.precise,
                                minOf(fix.observedAt, now),
                                end.demo,
                            )
                        } ?: nearestTerminal(table, fix, grant, now)
                    trip.copy(
                        near = nearHold(trip.near, NearCall.Fix(nearest)),
                        at = atTerminal(table, fix, grant, now),
                        atAt = minOf(fix.observedAt, now),
                        bands = emptyMap(),
                        off = nearest.off,
                        answered = true,
                        settled = false,
                        nearFix = if (nearest.places) fix else trip.nearFix,
                        nearNow = if (nearest.places) now else trip.nearNow,
                    )
                },
        ).let { if (route != null) it.lookedUp(table, route, now) else it }
    }

    /**
     * `chooseTrip`'s `fix` (rule 5, "Never towards where you are"): the
     * latest fix as the straight line to each terminal of the table, its
     * time, accuracy and speed, and whether it lies on land, before it
     * confirms any terminal too (it only decides which end of a trip is
     * FROM). Null with no fix; `chooseTrip` ignores one over 15 min old, out
     * on the water or faster than a walk. Memory only, like the fix.
     */
    fun tripFix(): TripFix? =
        settledFix.latest?.let { TripFix(it.fix.observedAt, it.fix.accuracyMeters, it.crows, it.demo, it.fix.speedMps, it.onLand) }

    /** The terminal the rider is held at, or the candidates, for `chooseTrip`; null with nothing held. */
    fun located(): Located? =
        dev.whenboat.core.engine
            .located(trip.near)

    /**
     * The terminal the first fix named, waiting for its confirming fix, with
     * nothing else held: never confirmed, so it shows no `NEAR YOU`. Only the
     * first run starts a trip from it (TripController). Memory only.
     */
    fun likely(): Located? {
        val hold = trip.near
        val terminal = hold?.challenger?.terminal
        return if (terminal == null || located() != null) null else Located(terminal, listOf(terminal), confirmed = false, demo = hold.demo)
    }

    /**
     * The picker's `Near you` rows among [listed] (:core `nearYou`): the
     * located terminal or candidates, then the terminals within 30 minutes of
     * the fix `nearHold` last acted on, quickest first, at most 4; none with
     * nothing located, without a precise [grant], or when the rows would be
     * one terminal or every terminal listed. Names only: it changes no trip or answer.
     */
    fun nearYou(
        table: TravelTable?,
        grant: LocationGrant,
        listed: Collection<String>,
    ): List<String> {
        val held = located()?.let { it.terminal?.let(::listOf) ?: it.candidates }.orEmpty()
        return dev.whenboat.core.engine
            .nearYou(table, trip.nearFix, grant, trip.nearNow ?: Instant.EPOCH, held, listed)
    }

    /**
     * When the confirming fix is due (commute-model.md "When fixes are
     * taken"): 20 s after a fix whose terminal is waiting in `nearHold` (a
     * challenger: a close pair's first fix, or a second terminal against the
     * held one), or whose band to [route]'s from-terminal is precise but not
     * yet agreeing. Null when nothing waits.
     */
    fun confirmDue(
        route: HereRoute?,
        now: Instant,
    ): Instant? {
        val challenger = trip.near?.challenger?.at
        val band =
            route?.let { r -> r.trip?.let { chosen(r, it, now).band } }?.takeIf { it.precise && !it.agrees }?.observedAt
        return listOfNotNull(challenger, band).minOrNull()?.plusSeconds(NearTuning.HOLD_CONFIRM_SECONDS)
    }

    /**
     * A first fix named a terminal that a second one has yet to confirm, and
     * nothing else is known from location. The first run shows a trip from it
     * ([likely]); until that trip is chosen the screen keeps `Finding your
     * terminal…` rather than say the rider is far away.
     */
    val waiting: Boolean get() = !trip.settled && located() == null && trip.near?.challenger != null

    /** No further confirming fix is coming: what is waiting stays waiting, and the screen moves on. */
    fun settled(): HereState = copy(trip = trip.copy(settled = true))

    /** This visit's attempt has ended, with a fix or without one. */
    val answered: Boolean get() = trip.answered

    /** An attempt ended with no fix, and none since. */
    val noFix: Boolean get() = failure != null && latest == null

    /** The last attempt found no travel table to look anything up in. */
    val noTable: Boolean get() = failure == OffReason.NoTable

    /** The last fix was plainly far from every terminal, or outside the table: the only case the `long way` line is true. */
    val far: Boolean get() = failure == null && (trip.off == NearOff.Far || trip.off == NearOff.OutOfArea)

    /** The main screen became visible with no route yet: the nearest-terminal hold's show event. */
    fun shownNear(now: Instant): HereState =
        copy(trip = trip.copy(near = nearHold(trip.near, NearCall.Show(now)), answered = false, settled = false))

    /**
     * The gate the rider is at, while the fix that said so is current: the
     * engine's `atTerminal` is null for a fix older than 120 s, so a rider who
     * was at the gate and walked away is never still "at the terminal".
     */
    private fun gateAt(now: Instant): String? = trip.at?.takeIf { gateUntil()?.let { now <= it } == true }

    private fun gateUntil(): Instant? = trip.atAt?.plusSeconds(NearTuning.MAX_AGE_SECONDS)

    /** The commute model's lookups for [route]: a walk, a drive and a bike band to FROM, their pace outputs, then the paced hold. */
    @Suppress("NestedBlockDepth") // Each layer once, and its pace band only when a band was found.
    private fun tripLookedUp(
        table: TravelTable?,
        route: HereRoute,
        side: TripSide,
        now: Instant,
    ): HereState {
        val f = fix ?: return this
        var computed = lookups
        var bands = trip.bands
        var straights = trip.straights
        if (side.setting != GettingThere.Other) {
            val fromKeys = tripLayers(route)
            (fromKeys + otherLayers(route)).forEach { k ->
                if (k !in computed) {
                    val earlier = previous[k.terminal to k.mode]?.takeIf { bandUsable(it, k.mode, now) }
                    val found = travelBand(table, k.terminal, k.mode, f, now, k.parking, earlier)
                    computed = computed + (k to found)
                    (found as? TravelLookup.Found)?.takeIf { k in fromKeys }?.let { b ->
                        paceBand(table, k.terminal, k.mode, f, k.parking, earlier, b.band)?.let { bands = bands + (k to it) }
                    }
                    if (k in fromKeys) straightFromHere(table, k.terminal, k.mode, f, now)?.let { straights = straights + (k to it) }
                }
            }
        }
        val next = copy(lookups = computed, trip = trip.copy(bands = bands, straights = straights))
        val chosen = next.chosen(route, side, now)
        return next.copy(trip = next.trip.copy(paced = paceHold(trip.paced, PaceHoldCall.Fix(chosen.key, route.near, chosen.band))))
    }

    private fun tripLayers(route: HereRoute) =
        listOf(
            LayerKey(route.from, TravelMode.Walk, null),
            LayerKey(route.from, TravelMode.Drive, route.parking),
            // A table built before bike gives `noTable` here, and Bike then keeps the usual time.
            LayerKey(route.from, TravelMode.Bike, null),
        )

    /**
     * The same fix to the route's other end, in each mode (no parking, as Apple and the web): the
     * engine's other-end rule drops the reach rows when the rider is plainly nearer TO than FROM.
     */
    private fun otherLayers(route: HereRoute) =
        listOf(TravelMode.Walk, TravelMode.Drive, TravelMode.Bike).map { LayerKey(route.to, it, null) }

    @Suppress("LongParameterList") // chooseMode's answer with the bands it chose between.
    private class Chosen(
        val mode: TravelMode?,
        val band: PaceBand?,
        val raw: Band?,
        val drive: PaceBand?,
        val walk: PaceBand?,
        val bike: PaceBand?,
        val key: PaceHoldKey,
    ) {
        /** The drive figure a walk beyond the walk table counts. */
        fun beyondWalk(side: TripSide): PaceBand? = drive?.takeIf { side.setting == GettingThere.Walk && walk == null }

        /**
         * The other ways from the same fix, as a tap on each would start from (leave-time.md "A boat still in port"):
         * each one's hold candidate, so an unfirm band never counts for less than the usual time.
         */
        fun ways(
            mode: TravelMode,
            side: TripSide,
        ): List<OtherWay> =
            listOf(TravelMode.Walk to walk, TravelMode.Bike to bike, TravelMode.Drive to drive).mapNotNull { (w, b) ->
                b?.takeIf { w != mode }?.let { OtherWay(w, holdCandidate(it, side.usual.minutes, side.pace).minutes, it.observedAt) }
            }
    }

    /** `chooseMode` over the usable bands to FROM, and the hold key it gives. */
    private fun chosen(
        route: HereRoute,
        side: TripSide,
        now: Instant,
    ): Chosen {
        fun usable(k: LayerKey) = (lookups[k] as? TravelLookup.Found)?.band?.takeIf { bandUsable(it, k.mode, now) }
        val (walkKey, driveKey, bikeKey) = tripLayers(route)

        fun paced(k: LayerKey) = usable(k)?.let { trip.bands[k] }?.let { narrowed(route.from, k.mode, it) }
        val walk = paced(walkKey)
        val drive = paced(driveKey)
        val bike = paced(bikeKey)
        val choice = chooseMode(side.setting, walk?.hiMinutes, drive?.hiMinutes, bikeHiMinutes = bike?.hiMinutes)
        val band =
            when (choice.mode) {
                TravelMode.Drive -> drive
                TravelMode.Bike -> bike
                TravelMode.Walk -> walk
                else -> null
            }
        val raw =
            when (choice.mode) {
                TravelMode.Drive -> usable(driveKey)
                TravelMode.Bike -> usable(bikeKey)
                TravelMode.Walk -> usable(walkKey)
                else -> null
            }
        return Chosen(
            choice.mode,
            band,
            band?.let { raw?.copy(loMinutes = it.loMinutes, hiMinutes = it.hiMinutes) },
            drive,
            walk,
            bike,
            // By the rider's way, so a hold outlives its band and a fix that gives none.
            PaceHoldKey(route.from, side.way, side.usual.minutes, side.pace),
        )
    }

    /**
     * The commute model's travel for [route] (commute-model.md section 3):
     * the usual time unless location is on with precise access; then the
     * paced basis near departure and the gate. With no band in the rider's
     * way the hold stands, and the drive figure beyond the walk table and the
     * straight line can only add time to it. [listed]: the travel table lists
     * FROM in the rider's way, or is still loading.
     * Flow: docs/flows/time-to-terminal.md#put-the-plan-together
     */
    @Suppress("CyclomaticComplexMethod", "ReturnCount") // The spec's table, row by row: off, the gate, a band, none.
    fun travel(
        route: HereRoute,
        access: LocationAccess,
        on: Boolean,
        now: Instant,
        listed: Boolean = true,
    ): HereTravel {
        val side =
            route.trip
                ?: return HereTravel(
                    usualPlan(TripSide(GettingThere.DEFAULT, UsualTime(route.accessMinutes, UsualSource.Typed, null), "usual")),
                    null,
                    null,
                    null,
                )
        val plain = usualPlan(side)
        if (!on || access != LocationAccess.Precise) return HereTravel(plain, null, null, null)

        fun unplaced(
            placed: Boolean,
            straight: Boolean,
        ) = unplaced(listed, side.usual.source, side.setting, placed, straight)
        if (fix == null) return HereTravel(plain, null, null, null, unplaced = unplaced(placed = false, straight = false))
        val c = chosen(route, side, now)
        val held = trip.paced?.takeIf { it.key == c.key }
        val standing = gateAt(now)
        val gate = atFrom(c.mode, c.band, standing, route.from)
        val beyondWalk = c.beyondWalk(side)
        // No band in the rider's way: what the fix says in a straight line (travel-time.md "Too far from here").
        val straight = straight(route, side, c, now)
        val (basis, source) = basis(route, side, c, held, straight?.second)
        val estimate = held?.takeIf { source == BasisSource.Band }
        val paced =
            when {
                estimate != null -> {
                    val from = estimate.band.observedAt.takeIf { c.band?.observedAt != it }
                    val mode = estimate.key.mode ?: TravelMode.Walk
                    plain.copy(
                        basis = basis,
                        fromBand = true,
                        travel = TravelBasis.Estimate(mode, estimate.band.estimate, side.pace, from),
                        drive = mode == TravelMode.Drive,
                    )
                }

                source == BasisSource.DriveFloor -> {
                    plain.copy(basis = basis, travel = TravelBasis.DriveFloor(basis), drive = beyondWalk != null)
                }

                else -> {
                    plain.copy(basis = basis)
                }
            }
        // With no band the hold's own way, while it counts: the reminder sheet starts from its minutes.
        val here =
            (c.mode ?: estimate?.key?.mode)?.let { m ->
                val other = (lookups[LayerKey(route.to, m, null)] as? TravelLookup.Found)?.band
                c.raw?.let { Here(m, HereStatus.Band, band = it, other = other, demo = demo, ways = c.ways(m, side)) }
                    ?: Here(m, HereStatus.Pending, demo = demo, ways = c.ways(m, side))
            }
        return HereTravel(
            paced.copy(suppressReach = gate.suppressReach, atFrom = gate.atFrom, atUntil = gateUntil().takeIf { standing != null }),
            here,
            lookEstimate(gate.atFrom, c.mode, c.band?.estimate).takeIf { before == null },
            c.band?.estimate,
            straight?.let { (way, s) -> tooFar(way, s) },
            unplaced(placed = held != null || c.band != null || beyondWalk != null || standing == route.from, straight = straight != null),
        )
    }

    /** The minutes before the buffer, and what gives them: with a usable band in the rider's way, and with none. */
    private fun basis(
        route: HereRoute,
        side: TripSide,
        c: Chosen,
        held: PaceHeld?,
        straight: Straight?,
    ): UnbandedBasis {
        if (c.mode == null) {
            val line = straight?.minutes?.takeIf { route.near }
            return unbandedBasis(route.near, held, side.usual.minutes, side.pace, c.beyondWalk(side)?.estimate, line)
        }
        val pb = paceBasis(route.near, held, side.usual.minutes, c.band)
        return UnbandedBasis(pb.basis, if (pb.fromBand) BasisSource.Band else BasisSource.Usual)
    }

    /** The straight line to FROM in the rider's way (walk, bike, drive) from the current fix, while it counts and no band is chosen. */
    private fun straight(
        route: HereRoute,
        side: TripSide,
        c: Chosen,
        now: Instant,
    ): Pair<TravelMode, Straight>? {
        val way = side.way?.takeIf { c.mode == null } ?: return null
        val key = tripLayers(route).first { it.mode == way }
        val s = trip.straights[key]?.takeIf { Duration.between(it.observedAt, now) <= TravelTuning.maxAge(way) }
        return s?.let { way to it }
    }

    /** The answer's `tooFar` for a walk or bike out of reach, until the fix stops counting; never for a drive. */
    private fun tooFar(
        way: TravelMode,
        s: Straight,
    ): TooFar? = TooFar(way, s.observedAt.plus(TravelTuning.maxAge(way)).plusMillis(1), demo).takeIf { s.tooFar && way != TravelMode.Drive }

    /**
     * What the journey line knows about the fix the leave time used for
     * [route] (commute-model.md "The journey line"): :core youLocation on the
     * lookup [mode] the answer's number came from, `off` without location
     * ([wanted] is the rider's switch and a pair the table holds); with a
     * fresh fix, the straight line from it to FROM (:core crowMm, null past
     * 60 km on either axis) and whether it gave a band in the chosen mode.
     * Whether the rider stands at TO is the gate test the answer's `atFrom`
     * uses. The same fix as the estimate, never a newer one: the distance
     * only changes when the leave time does.
     */
    fun journey(
        route: HereRoute,
        access: LocationAccess,
        wanted: Boolean,
        mode: TravelMode,
        now: Instant,
        /** The travel table lists FROM, or is still loading: a fix can give a distance. */
        listed: Boolean = true,
    ): JourneyFix {
        val grant = if (wanted) access.grant() else LocationGrant.Denied
        val you = youLocation(grant, fix, mode, now)
        val fresh = you.location == YouLocation.Fresh
        // The first fix, or the next once the last stopped counting, is on its way.
        val finding = listed && !fresh && grant == LocationGrant.Precise && (attempting || (fix == null && failure == null))
        return JourneyFix(
            if (finding) YouLocation.Finding else you.location,
            latest?.crows?.get(route.from).takeIf { fresh },
            atTo = gateAt(now)?.let { it == route.to } == true,
            until = you.until,
            hereBand = fresh && route.trip?.let { chosen(route, it, now).band } != null,
            early = before != null,
        )
    }

    /**
     * When the next fix is due for [route] (pace/cases.json `refixAt`): before
     * the band the answer uses expires (beyond the walk table, the drive band
     * whose floor it uses), and before a gate fix with no band goes stale.
     * `Custom time` refreshes only the gate. Null: none is due.
     * Flow: docs/flows/where-you-are.md#fix-again-before-it-expires
     */
    fun tripRefixAt(
        route: HereRoute,
        now: Instant,
    ): Instant? =
        route.trip?.let { side ->
            val c = chosen(route, side, now)
            val gate = gateAt(now)?.takeIf { it == route.from }?.let { trip.atAt }
            refixAt(
                side.setting,
                c.walk?.let { RefixBand(it.observedAt, it.hiMinutes) },
                c.drive?.let { RefixBand(it.observedAt, it.hiMinutes) },
                gate,
                bikeBand = c.bike?.let { RefixBand(it.observedAt, it.hiMinutes) },
                // No band in the rider's way: the fix is taken again, whether its straight line says too far or
                // sets the floor, or it was too rough, fast or old to say anything.
                straightAt = fix?.observedAt?.takeIf { c.mode == null && side.setting != GettingThere.Other },
            )
        }

    /** The usable band to [route]'s from-terminal in the chosen mode: when the next fix is due. */
    fun tripBandTime(
        route: HereRoute,
        now: Instant,
    ): Pair<Instant, TravelMode>? =
        route.trip?.let { side ->
            val c = chosen(route, side, now)
            (c.band ?: c.walk ?: c.drive)?.let { it.observedAt to (c.mode ?: if (c.walk != null) TravelMode.Walk else TravelMode.Drive) }
                // At a gate whose own cell has no estimate there is no band: the next fix is due by the fix's own age.
                ?: gateAt(now)?.let { trip.atAt }?.let { it to TravelMode.Walk }
        }

    /**
     * A lookup finished: the bands for [route]'s two terminals from the
     * current fix (computed once per terminal, mode and parking), then
     * [holdBasis] with the band to the from-terminal. Also run when the route,
     * `T`, mode or `near` changes without a new fix; holdBasis is idempotent.
     */
    fun lookedUp(
        table: TravelTable?,
        route: HereRoute,
        now: Instant,
    ): HereState {
        route.trip?.let { return tripLookedUp(table, route, it, now) }
        val f = fix
        var computed = lookups
        if (f != null) {
            listOf(route.from, route.to).distinct().forEach { t ->
                val k = route.layer(t)
                if (k !in computed) {
                    val earlier = previous[t to route.mode]?.takeIf { bandUsable(it, route.mode, now) }
                    computed = computed + (k to travelBand(table, t, route.mode, f, now, route.parking, earlier))
                }
            }
        }
        val band = (computed[route.layer(route.from)] as? TravelLookup.Found)?.band
        val hold = holdBasis(held, route.key, HoldEvent.Lookup, now, route.ownMinutes, route.near, band)
        return copy(lookups = computed, held = hold)
    }

    /** The main screen became visible: a hold more than 15 min after its band is released. */
    fun shown(
        route: HereRoute,
        now: Instant,
    ): HereState {
        val side = route.trip ?: return copy(held = holdBasis(held, route.key, HoldEvent.Show, now))
        val near = nearHold(trip.near, NearCall.Show(now))
        val paced = paceHold(trip.paced, PaceHoldCall.Show(chosen(route, side, now).key, now))
        return copy(trip = trip.copy(near = near, paced = paced, answered = false, settled = false))
    }

    /** The current fix's band to [route]'s from-terminal while usable (the re-fix timer reads it). */
    fun usableBand(
        route: HereRoute,
        now: Instant,
    ): Band? = (lookups[route.layer(route.from)] as? TravelLookup.Found)?.band?.takeIf { bandUsable(it, route.mode, now) }

    /**
     * The engine's `here` for [route] (docs/domain/travel-time.md "Off and
     * fallbacks"): off for a mode with no table, a denied or approximate
     * grant; a usable band; `noFix`/`noTable` after an attempt with nothing
     * usable; the lookup's own reason; `pending` while the first fix comes.
     *
     * The first rows of that table (a mode with no table, denied, the device's
     * location off, approximate) are basis `T` with no here segment, so they
     * carry no hold (the engine ignores one there too: `Here.notInUse`). The hold
     * stays in memory under its own rules (a show 15 min after its band, a new
     * key, the switch off, process death) and applies again once the grant
     * and the device's location are back.
     */
    fun here(
        route: HereRoute,
        access: LocationAccess,
        now: Instant,
    ): Here {
        val mode = route.mode

        fun off(reason: OffReason) = Here(mode, HereStatus.Off, reason, held = held, demo = demo)

        fun typed(reason: OffReason) = Here(mode, HereStatus.Off, reason, held = null, demo = demo)
        val found = lookups[route.layer(route.from)]
        val other = (lookups[route.layer(route.to)] as? TravelLookup.Found)?.band
        return when {
            !route.estimated -> typed(OffReason.NotEstimated)

            access == LocationAccess.Denied || access == LocationAccess.DeviceOff -> typed(OffReason.Denied)

            access == LocationAccess.Approximate -> typed(OffReason.Approximate)

            found is TravelLookup.Found && bandUsable(found.band, mode, now) -> band(mode, found, other)

            failure != null -> off(failure)

            found is TravelLookup.Off -> off(found.reason)

            // Expired, and a new fix is on its way: the engine ignores the band and keeps the hold.
            found is TravelLookup.Found -> band(mode, found, other)

            else -> Here(mode, HereStatus.Pending, held = held, demo = demo)
        }
    }

    private fun band(
        mode: TravelMode,
        found: TravelLookup.Found,
        other: Band?,
    ) = Here(mode, HereStatus.Band, band = found.band, other = other, held = held, demo = found.demo)

    companion object {
        /** Nothing known: the switch was just turned on, the process just started, or the state was dropped. */
        val Empty = HereState(null, false, null, emptyMap(), emptyMap(), null, TripPart())
    }
}
